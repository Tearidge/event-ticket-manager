import { fail } from './errors.js';

export function createAuthService({ users, passwords }) {
  const safe = ({ id, name, email, role }) => ({ id, name, email, role });
  return {
    async register({ name, email, password }) {
      if (await users.findByEmail(email)) fail('EMAIL_EXISTS', 'Bu e-posta adresi kullanılıyor.', 409);
      try {
        return safe(await users.create({ name, email, passwordHash: await passwords.hash(password), role: 'user' }));
      } catch (error) {
        if (error.code === 'DUPLICATE_EMAIL') fail('EMAIL_EXISTS', 'Bu e-posta adresi kullanılıyor.', 409);
        throw error;
      }
    },
    async login({ email, password }) {
      const user = await users.findByEmail(email);
      const valid = await passwords.verify(password, user?.passwordHash);
      if (!user || !valid) fail('INVALID_CREDENTIALS', 'E-posta veya parola hatalı.', 401);
      return safe(user);
    },
    async current(id) { const user = id ? await users.get(id) : null; return user ? safe(user) : null; },
  };
}
