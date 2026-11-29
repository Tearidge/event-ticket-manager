import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createSystem } from '../../src/composition/create-system.js';
import { createApp } from '../../src/http/app.js';
import { passwords } from '../../src/infrastructure/auth/passwords.js';

const uri = process.env.TEST_MONGODB_URI;
if (uri && !/^event_ticket_manager_test(?:_|$)/.test(new URL(uri).pathname.slice(1))) throw new Error('Güvenli test DB adı gerekiyor.');
const origin = 'http://localhost:5173';
const email = 'account-user@example.test', password = 'account-password-123';
let system, app, mine, peer;
const send = (client, path, body) => client.agent.patch(path).set('Origin', origin).set('x-csrf-token', client.csrf).send(body);
async function login(accountEmail = email, accountPassword = password, agent = request.agent(app)) {
  const csrf = (await agent.get('/api/auth/csrf')).body.token;
  const result = await agent.post('/api/auth/login').set('x-csrf-token', csrf).send({ email: accountEmail, password: accountPassword });
  return { agent, csrf: result.body.csrfToken ?? csrf, user: result.body.user, result };
}
describe.skipIf(!uri)('Hesap bilgileri, şifre değişikliği ve oturum iptali', () => {
  beforeAll(async () => { system = await createSystem(uri); });
  beforeEach(async () => {
    for (const model of Object.values(system.models)) await model.deleteMany({});
    const passwordHash = await passwords.hash(password);
    await system.models.User.insertMany([
      { name: 'Hesap Kullanıcısı', email, passwordHash, role: 'user' },
      { name: 'Diğer', email: 'taken@example.test', passwordHash, role: 'user' },
      { name: 'Admin', email: 'account-admin@example.test', passwordHash, role: 'admin' },
    ]);
    app = createApp({ system, secret: 'account-test-secret-at-least-32-characters', origin });
    mine = await login(); peer = await login();
    expect(mine.result.status).toBe(200); expect(peer.result.status).toBe(200);
  });
  afterAll(async () => { await system?.close(); });

  it('ad değişir; aynı hesap kimliği, rol ve diğer oturum korunur', async () => {
    const result = await send(mine, '/api/auth/profile', { name: 'Yeni Ad', email });
    expect(result.status).toBe(200);
    expect(result.body.user).toEqual({ id: mine.user.id, name: 'Yeni Ad', email, role: 'user' });
    expect(JSON.stringify(result.body)).not.toMatch(/passwordHash|scrypt|authVersion/);
    expect((await peer.agent.get('/api/auth/me')).body.user.name).toBe('Yeni Ad');
    expect((await send(mine, '/api/auth/profile', { name: 'Bir Başka Ad', email })).status).toBe(200);
  });
  it('e-posta değişikliği mevcut şifre olmadan veya yanlış şifreyle yapılmaz', async () => {
    const body = { name: 'Yeni', email: 'new@example.test' };
    expect((await send(mine, '/api/auth/profile', body)).body.error.code).toBe('CURRENT_PASSWORD_REQUIRED');
    expect((await send(mine, '/api/auth/profile', { ...body, currentPassword: 'incorrect-password' })).body.error.code).toBe('CURRENT_PASSWORD_INVALID');
    expect((await mine.agent.get('/api/auth/me')).body.user.email).toBe(email);
    expect((await system.repositories.users.get(mine.user.id)).authVersion).toBe(0);
  });
  it('e-posta değişince mevcut oturum yenilenir, diğer oturum kapanır ve yeni e-posta ile girilir', async () => {
    const oldCsrf = mine.csrf;
    const result = await send(mine, '/api/auth/profile', { name: 'Yeni', email: 'NEW@example.test', currentPassword: password });
    expect(result.status).toBe(200);
    expect(result.body.user.email).toBe('new@example.test');
    expect(result.body.csrfToken).not.toBe(oldCsrf);
    mine.csrf = result.body.csrfToken;
    expect((await mine.agent.get('/api/auth/me')).body.user.id).toBe(mine.user.id);
    expect((await peer.agent.get('/api/auth/me')).body.user).toBeNull();
    expect((await peer.agent.get('/api/me/reservations')).status).toBe(401);
    expect((await login()).result.status).toBe(401);
    expect((await login('new@example.test')).result.status).toBe(200);
    expect((await send(mine, '/api/auth/profile', { name: 'Güncel', email: 'new@example.test' })).status).toBe(200);
  });
  it('şifre değişir; eski giriş reddedilir, mevcut oturum açık kalır ve eski cihaz tekrar giriş yapabilir', async () => {
    const nextPassword = 'new-account-password-456';
    const result = await send(mine, '/api/auth/password', { currentPassword: password, newPassword: nextPassword, confirmPassword: nextPassword });
    expect(result.status).toBe(200);
    expect(JSON.stringify(result.body)).not.toMatch(/passwordHash|scrypt|authVersion/);
    mine.csrf = result.body.csrfToken;
    expect((await mine.agent.get('/api/auth/me')).body.user.id).toBe(mine.user.id);
    expect((await peer.agent.get('/api/auth/me')).body.user).toBeNull();
    expect((await login()).result.status).toBe(401);
    expect((await login(email, nextPassword, peer.agent)).result.status).toBe(200);
    expect((await send(mine, '/api/auth/profile', { name: 'Şifresi Güncel', email })).status).toBe(200);
  });
  it('yanlış mevcut şifre, kısa yeni şifre ve uyuşmayan tekrar reddedilir', async () => {
    const body = { currentPassword: password, newPassword: 'new-account-password', confirmPassword: 'new-account-password' };
    expect((await send(mine, '/api/auth/password', { ...body, currentPassword: 'wrong' })).body.error.code).toBe('CURRENT_PASSWORD_INVALID');
    expect((await send(mine, '/api/auth/password', { ...body, newPassword: 'short', confirmPassword: 'short' })).status).toBe(400);
    const mismatch = await send(mine, '/api/auth/password', { ...body, confirmPassword: 'different-password' });
    expect(mismatch.body.error.fields).toHaveProperty('confirmPassword');
    expect((await login()).result.status).toBe(200);
    expect((await system.repositories.users.get(mine.user.id)).authVersion).toBe(0);
  });
  it('e-posta çakışması, rol/hash/sürüm enjeksiyonu ve oturumsuz erişim reddedilir', async () => {
    expect((await send(mine, '/api/auth/profile', { name: 'Yeni', email: 'taken@example.test', currentPassword: password })).body.error.code).toBe('EMAIL_EXISTS');
    for (const extra of [{ role: 'admin' }, { passwordHash: 'injected' }, { authVersion: 10 }, { id: 'other' }]) {
      expect((await send(mine, '/api/auth/profile', { name: 'Yeni', email, ...extra })).status).toBe(400);
    }
    const agent = request.agent(app); const csrf = (await agent.get('/api/auth/csrf')).body.token;
    expect((await send({ agent, csrf }, '/api/auth/profile', { name: 'Yeni', email })).status).toBe(401);
    const administrator = await login('account-admin@example.test');
    const saved = await send(administrator, '/api/auth/profile', { name: 'Yeni Admin', email: 'account-admin@example.test' });
    expect(saved.body.user.role).toBe('admin');
    expect((await system.repositories.users.get(mine.user.id)).role).toBe('user');
  });
  it('eşzamanlı iki şifre değişikliğinde eski bilgilerle yalnız bir işlem başarılı olur', async () => {
    const alternatives = ['concurrent-password-one', 'concurrent-password-two'];
    const results = await Promise.all(alternatives.map(newPassword => send(mine, '/api/auth/password', { currentPassword: password, newPassword, confirmPassword: newPassword })));
    expect(results.filter(r => r.status === 200)).toHaveLength(1);
    expect(results.filter(r => r.status !== 200).every(r => [400, 401, 409].includes(r.status))).toBe(true);
    const winner = results.findIndex(r => r.status === 200);
    expect((await login(email, alternatives[winner])).result.status).toBe(200);
    expect((await login(email, alternatives[1 - winner])).result.status).toBe(401);
    expect((await system.repositories.users.get(mine.user.id)).authVersion).toBe(1);
  });
  it('sürüm alanı olmayan eski hesapla giriş ve şifre değişikliği çalışır', async () => {
    await system.models.User.collection.updateOne({ email }, { $unset: { authVersion: '' } });
    expect((await mine.agent.get('/api/auth/me')).body.user.id).toBe(mine.user.id);
    const result = await send(mine, '/api/auth/password', { currentPassword: password, newPassword: 'legacy-new-password', confirmPassword: 'legacy-new-password' });
    expect(result.status).toBe(200);
    expect((await system.repositories.users.get(mine.user.id)).authVersion).toBe(1);
    expect((await peer.agent.get('/api/auth/me')).body.user).toBeNull();
  });
});
