import { fail, requireUser } from './errors.js';
import { assertNewPassword } from './password-policy.js';

/**
 * @param {{users:import('../contracts/repositories.js').Users,
 * passwords:import('../contracts/repositories.js').Passwords}} dependencies
 */
export function createAuthService({ users, passwords }) {
  const safe = ({ id, name, email, role }) => ({ id, name, email, role });
  // Version stays inside the server/session boundary; HTTP returns only safe user fields.
  const authenticated = user => ({ user: safe(user), authVersion: user.authVersion ?? 0 });
  const account = async actor => {
    requireUser(actor);
    const user = await users.get(actor.id);
    if (!user) fail('UNAUTHENTICATED', 'Oturumunuzu yenileyin.');
    return user;
  };
  const verifyCurrent = async (password, user) => {
    if (!password) fail('CURRENT_PASSWORD_REQUIRED', 'Bu değişiklik için mevcut şifrenizi girin.');
    if (!await passwords.verify(password, user.passwordHash)) {
      fail('CURRENT_PASSWORD_INVALID', 'Mevcut şifre hatalı.');
    }
  };
  const save = async (user, input, revokeSessions) => {
    try {
      const updated = await users.updateAccount(user.id, input, user, revokeSessions);
      if (!updated) fail('ACCOUNT_CHANGED', 'Hesap bilgileri başka bir işlemde değişti. Sayfayı yenileyin.');
      return updated;
    } catch (error) {
      if (error.code === 'DUPLICATE_EMAIL') fail('EMAIL_EXISTS', 'Bu e-posta adresi kullanılıyor.');
      throw error;
    }
  };
  return {
    async register({ name, email, password }) {
      assertNewPassword(password);
      if (await users.findByEmail(email)) fail('EMAIL_EXISTS', 'Bu e-posta adresi kullanılıyor.');
      try {
        return authenticated(await users.create({ name, email, passwordHash: await passwords.hash(password), role: 'user' }));
      } catch (error) {
        if (error.code === 'DUPLICATE_EMAIL') fail('EMAIL_EXISTS', 'Bu e-posta adresi kullanılıyor.');
        throw error;
      }
    },
    async login({ email, password }) {
      const user = await users.findByEmail(email);
      const valid = await passwords.verify(password, user?.passwordHash);
      if (!user || !valid) fail('INVALID_CREDENTIALS', 'E-posta veya parola hatalı.');
      return authenticated(user);
    },
    async current(id, sessionVersion = 0) {
      const user = id ? await users.get(id) : null;
      return user && (user.authVersion ?? 0) === sessionVersion ? safe(user) : null;
    },
    async updateProfile(actor, { name, email, currentPassword }) {
      const user = await account(actor);
      const normalizedEmail = email.trim().toLowerCase();
      const emailChanged = normalizedEmail !== user.email;
      if (emailChanged) {
        await verifyCurrent(currentPassword, user);
        const existing = await users.findByEmail(normalizedEmail);
        if (existing && existing.id !== user.id) fail('EMAIL_EXISTS', 'Bu e-posta adresi kullanılıyor.');
      }
      const updated = await save(user, { name: name.trim(), email: normalizedEmail }, emailChanged);
      return { ...authenticated(updated), credentialsChanged: emailChanged };
    },
    async changePassword(actor, { currentPassword, newPassword }) {
      const user = await account(actor);
      await verifyCurrent(currentPassword, user);
      assertNewPassword(newPassword, 'newPassword');
      const updated = await save(user, { passwordHash: await passwords.hash(newPassword) }, true);
      return authenticated(updated);
    },
  };
}
