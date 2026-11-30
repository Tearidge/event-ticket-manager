import { describe, expect, it, vi } from 'vitest';
import { createAuthService } from '../../src/services/auth.js';

function fixture() {
  let stored = { id: 'user-1', name: 'User', email: 'user@example.test', role: 'user', passwordHash: 'hash:old-password', authVersion: 0 };
  const users = {
    create: vi.fn(async input => ({ id: 'new-user', authVersion: 0, ...input })),
    get: vi.fn(async () => ({ ...stored })),
    findByEmail: vi.fn(async email => email === stored.email ? { ...stored } : null),
    updateAccount: vi.fn(async (id, input, expected, revoke) => {
      if (expected.authVersion !== stored.authVersion || expected.passwordHash !== stored.passwordHash) return null;
      stored = { ...stored, ...input, authVersion: stored.authVersion + (revoke ? 1 : 0) };
      return { ...stored };
    }),
  };
  const passwords = { hash: vi.fn(async value => 'hash:' + value), verify: vi.fn(async (value, encoded) => encoded === 'hash:' + value) };
  return { users, passwords, auth: createAuthService({ users, passwords }), actor: { id: stored.id, role: stored.role },
    peek: () => stored, changeExternally: () => { stored = { ...stored, authVersion: 1, passwordHash: 'hash:other-password' }; } };
}

describe('Altyapıdan bağımsız hesap kuralları', () => {
  it.each([9, 129])('HTTP olmadan %i karakterlik yeni parola iki akışta da reddedilir', async length => {
    const { auth, actor, users, passwords, peek } = fixture();
    const invalid = 'x'.repeat(length);
    await expect(auth.register({ name: 'Yeni', email: 'new@example.test', password: invalid })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR', fields: { password: 'Parola 10–128 karakter olmalıdır.' },
    });
    await expect(auth.changePassword(actor, { currentPassword: 'old-password', newPassword: invalid })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR', fields: { newPassword: 'Parola 10–128 karakter olmalıdır.' },
    });
    expect(passwords.hash).not.toHaveBeenCalled();
    expect(users.create).not.toHaveBeenCalled();
    expect(users.updateAccount).not.toHaveBeenCalled();
    expect(peek().authVersion).toBe(0);
  });
  it.each([10, 128])('yeni parola sınırda kabul edilir: %i', async length => {
    const { auth, actor, users, passwords, peek } = fixture();
    const valid = 'x'.repeat(length);
    await auth.register({ name: 'Yeni', email: 'new@example.test', password: valid });
    expect(users.create).toHaveBeenCalledWith(expect.objectContaining({ passwordHash: 'hash:' + valid }));
    await auth.changePassword(actor, { currentPassword: 'old-password', newPassword: valid });
    expect(passwords.hash).toHaveBeenCalledTimes(2);
    expect(peek().authVersion).toBe(1);
  });
  it('giriş servisi eski kısa parolayı doğrular; yeni parola politikasını uygulamaz', async () => {
    const { auth, users, passwords } = fixture();
    users.findByEmail.mockResolvedValue({ id: 'legacy', name: 'Legacy', role: 'user', email: 'old@example.test', passwordHash: 'hash:short' });
    expect((await auth.login({ email: 'old@example.test', password: 'short' })).user.id).toBe('legacy');
    expect(passwords.hash).not.toHaveBeenCalled();
  });
  it('oturumsuz profil ve şifre değişikliği reddedilir', async () => {
    const { auth } = fixture();
    await expect(auth.updateProfile(null, { name: 'Yeni', email: 'user@example.test' })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(auth.changePassword(null, {})).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
  it('ad değişikliği şifre gerektirmez ve oturumları kapatmaz', async () => {
    const { auth, actor, passwords, peek } = fixture();
    const result = await auth.updateProfile(actor, { name: ' Yeni Ad ', email: 'USER@example.test' });
    expect(result.user.name).toBe('Yeni Ad');
    expect(result.credentialsChanged).toBe(false);
    expect(peek().authVersion).toBe(0);
    expect(passwords.verify).not.toHaveBeenCalled();
  });
  it('e-posta değişikliği mevcut şifre ister', async () => {
    const { auth, actor, users } = fixture();
    await expect(auth.updateProfile(actor, { name: 'User', email: 'new@example.test' })).rejects.toMatchObject({ code: 'CURRENT_PASSWORD_REQUIRED' });
    await expect(auth.updateProfile(actor, { name: 'User', email: 'new@example.test', currentPassword: 'wrong' })).rejects.toMatchObject({ code: 'CURRENT_PASSWORD_INVALID' });
    expect(users.updateAccount).not.toHaveBeenCalled();
  });
  it('başkasının e-postası alınamaz', async () => {
    const { auth, actor, users } = fixture();
    users.findByEmail.mockResolvedValue({ id: 'other', email: 'taken@example.test' });
    await expect(auth.updateProfile(actor, { name: 'User', email: 'taken@example.test', currentPassword: 'old-password' })).rejects.toMatchObject({ code: 'EMAIL_EXISTS' });
    expect(users.updateAccount).not.toHaveBeenCalled();
  });
  it('e-posta değişince sürüm artar; cevapta yalnız güvenli kullanıcı bilgileri vardır', async () => {
    const { auth, actor, peek } = fixture();
    const result = await auth.updateProfile(actor, { name: 'User', email: 'new@example.test', currentPassword: 'old-password' });
    expect(result.credentialsChanged).toBe(true);
    expect(peek().authVersion).toBe(1);
    expect(result.user).toEqual({ id: 'user-1', name: 'User', email: 'new@example.test', role: 'user' });
    expect(await auth.current(actor.id, 0)).toBeNull();
  });
  it('yeni şifre hash olarak saklanır, rol korunur ve eski oturum sürümü reddedilir', async () => {
    const { auth, actor, peek } = fixture();
    const result = await auth.changePassword(actor, { currentPassword: 'old-password', newPassword: 'new-password' });
    expect(peek().passwordHash).toBe('hash:new-password');
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user).not.toHaveProperty('authVersion');
    expect(result.user.role).toBe('user');
    expect(await auth.current(actor.id, 0)).toBeNull();
    expect(await auth.current(actor.id, result.authVersion)).toEqual(result.user);
  });
  it('eşzamanlı değişiklikte eski bilgilerle yazma yapılmaz', async () => {
    const { auth, actor, users } = fixture();
    users.updateAccount.mockResolvedValue(null);
    await expect(auth.changePassword(actor, { currentPassword: 'old-password', newPassword: 'new-password' })).rejects.toMatchObject({ code: 'ACCOUNT_CHANGED' });
  });
  it('giriş doğrulamasıyla yarışan şifre değişikliği eski şifreye yeni sürüm vermez', async () => {
    const { auth, passwords, changeExternally, actor } = fixture();
    passwords.verify.mockImplementation(async () => { changeExternally(); return true; });
    const login = await auth.login({ email: 'user@example.test', password: 'old-password' });
    expect(login.authVersion).toBe(0);
    expect(await auth.current(actor.id, login.authVersion)).toBeNull();
  });
});
