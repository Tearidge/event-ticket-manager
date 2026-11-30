import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createSystem } from '../../src/composition/create-system.js';
import { createApp } from '../../src/http/app.js';
import { passwords } from '../../src/infrastructure/auth/passwords.js';
import { demoImages, seedDemoImages } from '../../src/infrastructure/mongo/demo-images.js';
import { backfillNotificationTypes } from '../../src/infrastructure/mongo/migrations.js';

const uri = process.env.TEST_MONGODB_URI;
const enabled = Boolean(uri);
if (enabled && !/^event_ticket_manager_test(?:_|$)/.test(new URL(uri).pathname.slice(1))) {
  throw new Error('TEST_MONGODB_URI yalnız event_ticket_manager_test adlı veya bu önekli test veritabanına işaret edebilir.');
}
const origin = 'http://localhost:5173';
let system, app, admin, user, other;
const credentials = { email: 'test-user@example.test', password: 'test-password-123' };
const eventData = (capacity = 8) => ({ title: 'Test etkinliği', description: 'Entegrasyon testi için oluşturulan örnek etkinlik açıklaması.', category: 'Teknoloji', location: 'İstanbul', startsAt: new Date(Date.now() + 86400000).toISOString(), ticketTypes: [{ name: 'Genel giriş', priceMinor: 12550, capacity }] });
async function login(email, password = credentials.password) {
  const agent = request.agent(app);
  let csrf = (await agent.get('/api/auth/csrf')).body.token;
  const result = await agent.post('/api/auth/login').set('Origin', origin).set('x-csrf-token', csrf).send({ email, password });
  expect(result.status).toBe(200);
  csrf = result.body.csrfToken;
  return { agent, csrf, user: result.body.user };
}
const send = (client, method, path, data = {}) => client.agent[method](path).set('Origin', origin).set('x-csrf-token', client.csrf).send(data);
async function newEvent(capacity = 8) {
  const result = await send(admin, 'post', '/api/admin/events', eventData(capacity));
  expect(result.status).toBe(201);
  return result.body;
}
const reserve = (client, event, quantity = 1, key = randomUUID()) => send(client, 'post', '/api/reservations', { eventId: event.id, ticketTypeId: event.ticketTypes[0].id, quantity }).set('idempotency-key', key);

describe.skipIf(!enabled)('Gerçek MongoDB replica set API akışları', () => {
  beforeAll(async () => { system = await createSystem(uri); });
  beforeEach(async () => {
    app = createApp({ system, secret: 'integration-test-secret-at-least-32-characters', origin });
    for (const model of Object.values(system.models)) await model.deleteMany({});
    const passwordHash = await passwords.hash(credentials.password);
    await system.models.User.insertMany([
      { name: 'Admin', email: 'test-admin@example.test', passwordHash, role: 'admin' },
      { name: 'User', email: credentials.email, passwordHash, role: 'user' },
      { name: 'Other', email: 'test-other@example.test', passwordHash, role: 'user' },
    ]);
    admin = await login('test-admin@example.test'); user = await login(credentials.email); other = await login('test-other@example.test');
  });
  afterAll(async () => { if (system) await system.close(); });

  it('ObjectId API biçimi geçersiz kimlikte 400, bulunamayan geçerli kimlikte 404 döndürür', async () => {
    for (const id of ['abc', 'g'.repeat(24), 'a'.repeat(25)]) {
      const result = await user.agent.get(`/api/events/${id}`);
      expect(result.status).toBe(400);
      expect(result.body).toEqual({ error: { code: 'VALIDATION_ERROR', message: 'Lütfen alanları kontrol edin.', fields: { '': 'Geçersiz kayıt kimliği.' } } });
      const posted = await send(user, 'post', `/api/reservations/${id}/cancel`);
      expect(posted.status).toBe(400);
      expect(posted.body.error.code).toBe('VALIDATION_ERROR');
    }
    const missing = await user.agent.get('/api/events/000000000000000000000000');
    expect(missing.status).toBe(404);
    expect(missing.body.error).toEqual({ code: 'NOT_FOUND', message: 'Etkinlik bulunamadı.' });
  });

  it('eski bildirimlere tür eklenir; anahtar değişse de açık tür, metin ve okundu durumu korunur', async () => {
    const createdAt = new Date('2026-01-01T12:00:00Z'), readAt = new Date('2026-01-02T12:00:00Z');
    await system.models.Notification.collection.insertMany([
      { userId: user.user.id, title: 'Eski iptal', message: 'Korunacak metin', dedupKey: 'event-cancel:legacy', readAt, createdAt, updatedAt: createdAt },
      { userId: user.user.id, title: 'Eski rezervasyon', message: 'Korunacak metin', dedupKey: 'reservation-cancel:legacy', readAt: null, createdAt, updatedAt: createdAt },
      { userId: user.user.id, title: 'Genel', message: 'Korunacak metin', dedupKey: 'old-key', readAt: null, createdAt, updatedAt: createdAt },
      { userId: user.user.id, title: 'Yeni açık tür', message: 'Korunacak metin', type: 'event_cancelled', dedupKey: 'different-key', readAt: null, createdAt, updatedAt: createdAt },
    ]);
    await backfillNotificationTypes(system.models);
    await backfillNotificationTypes(system.models);
    const records = await system.models.Notification.collection.find({}).toArray();
    expect(Object.fromEntries(records.map(n => [n.dedupKey, n.type]))).toEqual({
      'event-cancel:legacy': 'event_cancelled', 'reservation-cancel:legacy': 'reservation_cancelled',
      'old-key': 'general', 'different-key': 'event_cancelled',
    });
    expect(records.every(n => n.message === 'Korunacak metin' && n.updatedAt.getTime() === createdAt.getTime())).toBe(true);
    expect(records.find(n => n.dedupKey === 'event-cancel:legacy').readAt).toEqual(readAt);
    const result = (await user.agent.get('/api/me/notifications')).body;
    expect(result.unread).toBe(3);
    expect(result.items.every(n => ['event_cancelled', 'reservation_cancelled', 'general'].includes(n.type))).toBe(true);
  });

  it('aynı bilet kimliğiyle iki tür reddedilir; kapasitesi 1 olan türden 5 bilet satılamaz', async () => {
    const event = await newEvent(1);
    const ticket = event.ticketTypes[0];
    const body = { ...eventData(), startsAt: event.startsAt, ticketTypes: [
      { id: ticket.id, name: 'Birinci tür', priceMinor: 1000, capacity: 1 },
      { id: ticket.id, name: 'İkinci tür', priceMinor: 1000, capacity: 10 },
    ] };
    await expect(system.events.update(admin.user, event.id, body)).rejects.toMatchObject({ code: 'DUPLICATE_TICKET_ID' });
    for (const secondId of [ticket.id, ticket.id.toUpperCase()]) {
      const result = await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...body, ticketTypes: [body.ticketTypes[0], { ...body.ticketTypes[1], id: secondId }] });
      expect(result.status).toBe(400); expect(result.body.error.code).toBe('DUPLICATE_TICKET_ID');
    }
    expect((await system.repositories.events.get(event.id)).ticketTypes).toEqual(event.ticketTypes);
    expect((await reserve(user, event, 5)).body.error.code).toBe('INSUFFICIENT_CAPACITY');
    expect((await reserve(user, event, 1)).status).toBe(201);
    expect((await reserve(other, event, 1)).body.error.code).toBe('INSUFFICIENT_CAPACITY');
    const current = await system.repositories.events.get(event.id);
    expect(current.ticketTypes[0].reserved).toBe(1);
    expect(await system.models.Reservation.countDocuments()).toBe(1);
  });
  it('yabancı veya uydurulmuş bilet kimliği reddedilir; yeni türün kimliğini backend üretir', async () => {
    const event = await newEvent(1), foreign = await newEvent(10);
    const input = { ...eventData(), startsAt: event.startsAt, ticketTypes: [
      { id: event.ticketTypes[0].id.toUpperCase(), name: 'Mevcut tür', priceMinor: 1000, capacity: 1 },
      { name: 'Yeni tür', priceMinor: 2000, capacity: 10 },
    ] };
    for (const id of [foreign.ticketTypes[0].id, new system.models.Event.base.Types.ObjectId().toString()]) {
      const invalid = { ...input, ticketTypes: [input.ticketTypes[0], { ...input.ticketTypes[1], id }] };
      expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, invalid)).body.error.code).toBe('INVALID_TICKET_ID');
      expect((await send(admin, 'post', '/api/admin/events', invalid)).body.error.code).toBe('INVALID_TICKET_ID');
    }
    expect(await system.models.Event.countDocuments()).toBe(2);
    const result = await send(admin, 'patch', `/api/admin/events/${event.id}`, input);
    expect(result.status).toBe(200);
    expect(result.body.ticketTypes[0].id).toBe(event.ticketTypes[0].id);
    expect(result.body.ticketTypes[1].id).toMatch(/^[a-f\d]{24}$/);
    expect(result.body.ticketTypes[1].id).not.toBe(foreign.ticketTypes[0].id);
    expect(new Set(result.body.ticketTypes.map(t => t.id)).size).toBe(2);
    const reservation = await send(user, 'post', '/api/reservations', { eventId: event.id, ticketTypeId: result.body.ticketTypes[1].id, quantity: 5 }).set('idempotency-key', randomUUID());
    expect(reservation.status).toBe(201);
    expect((await system.repositories.events.get(event.id)).ticketTypes.map(t => t.reserved)).toEqual([0, 5]);
  });
  it('önceden bozulmuş mükerrer kimlikli kayıtta tahsis güvenli biçimde reddedilir', async () => {
    const event = await newEvent(1);
    const objectId = new system.models.Event.base.Types.ObjectId(event.ticketTypes[0].id);
    await system.models.Event.collection.updateOne({ _id: new system.models.Event.base.Types.ObjectId(event.id) }, { $set: { ticketTypes: [
      { _id: objectId, name: 'Birinci tür', priceMinor: 1000, capacity: 1, reserved: 0 },
      { _id: objectId, name: 'İkinci tür', priceMinor: 1000, capacity: 10, reserved: 0 },
    ] } });
    expect((await reserve(user, event, 5)).body.error.code).toBe('INSUFFICIENT_CAPACITY');
    expect((await reserve(user, event, 1)).body.error.code).toBe('INSUFFICIENT_CAPACITY');
    expect((await system.repositories.events.get(event.id)).ticketTypes.map(t => t.reserved)).toEqual([0, 0]);
    expect(await system.models.Reservation.countDocuments()).toBe(0);
  });

  it('bildirim silme CSRF ve sahiplik ister; sayaç güncellenir ve rezervasyon korunur', async () => {
    const event = await newEvent();
    const reservation = (await reserve(user, event)).body;
    await send(admin, 'post', `/api/admin/events/${event.id}/cancel`, { reason: 'Program değişikliği' });
    const notification = (await user.agent.get('/api/me/notifications')).body.items[0];
    const path = `/api/me/notifications/${notification.id}`;
    expect((await user.agent.delete(path)).status).toBe(403);
    expect((await send(other, 'delete', path)).status).toBe(404);
    expect(await system.models.Notification.countDocuments()).toBe(1);
    expect((await send(user, 'delete', path)).status).toBe(204);
    const current = (await user.agent.get('/api/me/notifications')).body;
    expect(current.items).toEqual([]); expect(current.unread).toBe(0); expect(current.pages).toBe(0);
    expect((await send(user, 'delete', path)).status).toBe(404);
    expect((await system.repositories.reservations.get(reservation.id)).status).toBe('cancelled');
    await send(admin, 'post', `/api/admin/events/${event.id}/cancel`, { reason: 'Tekrar' });
    expect(await system.models.Notification.countDocuments()).toBe(0);
  });

  it('demo URL görselleri liste/detay/rezervasyonda görünür; seed mevcut yüklemeyi değiştirmez', async () => {
    const input = { ...eventData(), title: demoImages[0].title };
    const event = (await send(admin, 'post', '/api/admin/events', input)).body;
    await seedDemoImages(system.models);
    expect((await request(app).get(`/api/events/${event.id}`)).body.imageUrl).toBe(demoImages[0].url);
    expect((await request(app).get('/api/events')).body.items[0].imageUrl).toBe(demoImages[0].url);
    await reserve(user, event);
    expect((await user.agent.get('/api/me/reservations')).body[0].imageUrl).toBe(demoImages[0].url);
    const image = { contentType: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=' };
    await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, startsAt: event.startsAt, ticketTypes: event.ticketTypes.map(({ reserved, ...t }) => t), image });
    await seedDemoImages(system.models);
    const stored = await system.repositories.events.get(event.id);
    expect(stored.imageInfo.source).toBe('upload');
    expect(stored).not.toHaveProperty('imageUrl');
    expect((await request(app).get(`/api/events/${event.id}`)).body).not.toHaveProperty('imageInfo');
    const current = (await user.agent.get('/api/me/reservations')).body[0];
    expect(current.imageUrl).toContain(`/api/me/reservations/${current.id}/image`);
    await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, startsAt: event.startsAt, ticketTypes: event.ticketTypes.map(({ reserved, ...t }) => t), image: null });
    expect((await user.agent.get('/api/me/reservations')).body[0].imageUrl).toBeNull();
    await seedDemoImages(system.models);
    expect((await user.agent.get('/api/me/reservations')).body[0].imageUrl).toBe(demoImages[0].url);
  });
  it('rezervasyon görseli yalnız sahibine açılır; etkinlik iptalinden sonra da görünür', async () => {
    const image = { contentType: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=' };
    const event = (await send(admin, 'post', '/api/admin/events', { ...eventData(), image })).body;
    const reservation = (await reserve(user, event)).body;
    const url = (await user.agent.get('/api/me/reservations')).body[0].imageUrl;
    expect((await request(app).get(url)).status).toBe(401);
    expect((await other.agent.get(url)).status).toBe(404);
    await send(admin, 'post', `/api/admin/events/${event.id}/cancel`, { reason: 'Örnek iptal' });
    expect((await request(app).get(event.imageUrl)).status).toBe(404);
    const result = await user.agent.get(url);
    expect(result.status).toBe(200);
    expect(result.headers['cache-control']).toBe('private, no-store');
    expect(result.body.toString('base64')).toBe(image.base64);
    expect((await user.agent.get('/api/me/reservations')).body[0].id).toBe(reservation.id);
  });

  it('kayıt yalnız user oluşturur; rol enjeksiyonu reddedilir ve parola sızmaz', async () => {
    const agent = request.agent(app);
    const { token } = (await agent.get('/api/auth/csrf')).body;
    const data = { name: 'Yeni Kullanıcı', email: 'new@example.test', password: 'test-password-456' };
    expect((await agent.post('/api/auth/register').set('x-csrf-token', token).send({ ...data, role: 'admin' })).status).toBe(400);
    const result = await agent.post('/api/auth/register').set('x-csrf-token', token).send(data);
    expect(result.status).toBe(201);
    expect(result.body.user.role).toBe('user');
    expect(JSON.stringify(result.body)).not.toMatch(/passwordHash|scrypt/);
    expect((await agent.get('/api/auth/me')).body.user.email).toBe(data.email);
  });
  it('yetki, CSRF, geçersiz kimlik ve bilinmeyen alanlar tutarlı reddedilir', async () => {
    expect((await send(user, 'post', '/api/admin/events', eventData())).status).toBe(403);
    expect((await admin.agent.post('/api/admin/events').send(eventData())).status).toBe(403);
    expect((await admin.agent.post('/api/admin/events').set('Origin', 'https://foreign.test').set('x-csrf-token', admin.csrf).send(eventData())).status).toBe(403);
    expect((await request(app).get('/api/events/invalid')).body.error.code).toBe('VALIDATION_ERROR');
    expect((await request(app).get('/api/events?unknown=1')).status).toBe(400);
  });
  it('giriş denemeleri sınırlandırılır', async () => {
    const limitedApp = createApp({ system, secret: 'integration-test-secret-at-least-32-characters', origin, loginLimit: { limit: 1 } });
    const agent = request.agent(limitedApp);
    const token = (await agent.get('/api/auth/csrf')).body.token;
    const attempt = () => agent.post('/api/auth/login').set('x-csrf-token', token).send({ email: credentials.email, password: 'incorrect-password' });
    expect((await attempt()).status).toBe(401);
    const result = await attempt();
    expect(result.status).toBe(429);
    expect(result.headers['retry-after']).toBeTruthy();
  });
  it('eşzamanlı rezervasyonlar kontenjanı aşmaz', async () => {
    const event = await newEvent(5);
    const results = await Promise.all(Array.from({ length: 12 }, () => reserve(user, event)));
    expect(results.filter(r => r.status === 201)).toHaveLength(5);
    expect(results.filter(r => r.status === 409)).toHaveLength(7);
    expect(await system.models.Reservation.countDocuments({ status: 'confirmed' })).toBe(5);
    expect((await system.repositories.events.get(event.id)).ticketTypes[0].reserved).toBe(5);
  });
  it('eşzamanlı aynı istek tek kayıt ve tek kontenjan değişikliği üretir', async () => {
    const event = await newEvent(); const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 6 }, () => reserve(user, event, 2, key)));
    expect(results.map(r => r.status)).toEqual(Array(6).fill(201));
    expect(new Set(results.map(r => r.body.id)).size).toBe(1);
    expect(await system.models.Reservation.countDocuments()).toBe(1);
    expect((await system.repositories.events.get(event.id)).ticketTypes[0].reserved).toBe(2);
    expect((await reserve(user, event, 3, key)).body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });
  it('kullanıcı iptali sahiplik denetler ve yalnız bir kez iade/bildirim üretir', async () => {
    const event = await newEvent(); const reservation = (await reserve(user, event, 2)).body;
    expect((await send(other, 'post', `/api/reservations/${reservation.id}/cancel`)).status).toBe(404);
    const results = await Promise.all(Array.from({ length: 4 }, () => send(user, 'post', `/api/reservations/${reservation.id}/cancel`)));
    expect(results.every(r => r.status === 200)).toBe(true);
    expect((await system.repositories.events.get(event.id)).ticketTypes[0].reserved).toBe(0);
    expect(await system.models.Notification.countDocuments()).toBe(1);
    expect((await user.agent.get('/api/me/notifications')).body.items[0].message).toContain('iade edilecektir');
  });
  it('rezervasyonlu silme gerekçe ister; geçmiş korunur, tüm iptaller/bildirimler atomiktir', async () => {
    const event = await newEvent(); await reserve(user, event, 2); await reserve(other, event);
    expect((await send(admin, 'delete', `/api/admin/events/${event.id}`)).body.error.code).toBe('REASON_REQUIRED');
    expect((await send(admin, 'delete', `/api/admin/events/${event.id}`, { reason: 'Mekân değişikliği' })).status).toBe(200);
    expect((await request(app).get(`/api/events/${event.id}`)).status).toBe(404);
    expect((await system.repositories.events.get(event.id)).status).toBe('removed');
    expect(await system.models.Reservation.countDocuments({ status: 'cancelled' })).toBe(2);
    expect(await system.models.Notification.countDocuments()).toBe(2);
    await send(admin, 'delete', `/api/admin/events/${event.id}`, { reason: 'Tekrar' });
    expect(await system.models.Notification.countDocuments()).toBe(2);
    const notification = (await user.agent.get('/api/me/notifications')).body.items[0];
    expect((await send(other, 'post', `/api/me/notifications/${notification.id}/read`)).status).toBe(404);
    expect((await send(user, 'post', `/api/me/notifications/${notification.id}/read`)).body.readAt).toBeTruthy();
    expect((await user.agent.get('/api/me/notifications')).body.unread).toBe(0);
  });
  it('transaction içinde son adım hata verirse tüm iptal geri alınır', async () => {
    const event = await newEvent(); await reserve(user, event);
    const original = system.models.Notification.insertMany;
    system.models.Notification.insertMany = async () => { throw new Error('Injected storage failure'); };
    try { expect((await send(admin, 'post', `/api/admin/events/${event.id}/cancel`, { reason: 'Test iptali' })).status).toBe(500); }
    finally { system.models.Notification.insertMany = original; }
    expect((await system.repositories.events.get(event.id)).status).toBe('active');
    expect((await system.repositories.events.get(event.id)).ticketTypes[0].reserved).toBe(1);
    expect(await system.models.Reservation.countDocuments({ status: 'confirmed' })).toBe(1);
  });
  it('etkinlik iptali ve rezervasyon yarışı tutarlı biter', async () => {
    const event = await newEvent(50);
    await reserve(user, event);
    const results = await Promise.all([
      send(admin, 'post', `/api/admin/events/${event.id}/cancel`, { reason: 'Organizasyon iptali' }),
      ...Array.from({ length: 6 }, () => reserve(user, event)),
    ]);
    expect(results[0].status).toBe(200);
    const repeated = await send(admin, 'post', `/api/admin/events/${event.id}/cancel`, { reason: 'Tekrar istek' });
    expect(repeated.body).toEqual(results[0].body);
    expect((await system.repositories.events.get(event.id)).ticketTypes[0].reserved).toBe(0);
    expect(await system.models.Reservation.countDocuments({ status: 'confirmed' })).toBe(0);
    expect(await system.models.Notification.countDocuments()).toBe(await system.models.Reservation.countDocuments());
  });
  it('rezervasyonlu etkinlikte tarih/fiyat kilitlidir, kapasite rezerve adedin altına inemez', async () => {
    const event = await newEvent(); await reserve(user, event, 3);
    const input = { ...eventData(), startsAt: event.startsAt, ticketTypes: event.ticketTypes.map(({ reserved, ...ticket }) => ticket) };
    expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, startsAt: new Date(Date.now() + 172800000).toISOString() })).body.error.code).toBe('EVENT_LOCKED');
    input.ticketTypes[0].capacity = 2;
    expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, input)).body.error.code).toBe('CAPACITY_BELOW_RESERVED');
    input.ticketTypes[0].capacity = 10;
    expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, title: 'Yeni başlık' })).status).toBe(200);
  });
  it('rezervasyonsuz silme fizikseldir ve çıkış oturumu kapatır', async () => {
    const event = await newEvent();
    expect((await send(admin, 'delete', `/api/admin/events/${event.id}`)).status).toBe(200);
    expect(await system.repositories.events.get(event.id)).toBeNull();
    expect((await send(user, 'post', '/api/auth/logout')).status).toBe(204);
    expect((await user.agent.get('/api/me/reservations')).status).toBe(401);
  });
  it('aktif rezervasyon yoksa gerekçesiz iptal olur; aktif varsa reddedilir', async () => {
    const empty = await newEvent();
    expect((await send(admin, 'post', `/api/admin/events/${empty.id}/cancel`)).status).toBe(200);
    const event = await newEvent();
    const reservation = (await reserve(user, event)).body;
    expect((await send(admin, 'post', `/api/admin/events/${event.id}/cancel`)).body.error.code).toBe('REASON_REQUIRED');
    await send(user, 'post', `/api/reservations/${reservation.id}/cancel`);
    expect((await send(admin, 'post', `/api/admin/events/${event.id}/cancel`)).status).toBe(200);
    expect(await system.models.Notification.countDocuments()).toBe(1);
  });
  it('görsel etkinlikle kaydedilir; JSON listesine sızmaz, korunur/değişir/kaldırılır', async () => {
    const image = { contentType: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=' };
    const input = { ...eventData(), image };
    const result = await send(admin, 'post', '/api/admin/events', input);
    expect(result.status).toBe(201);
    const event = result.body;
    expect(event.imageUrl).toContain(`/api/events/${event.id}/image`);
    expect(JSON.stringify((await request(app).get('/api/events')).body)).not.toContain(image.base64);
    expect(event).not.toHaveProperty('image');
    let downloaded = await request(app).get(event.imageUrl);
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers['content-type']).toMatch(/^image\/png/);
    expect(downloaded.body.toString('base64')).toBe(image.base64);
    await send(admin, 'patch', `/api/admin/events/${event.id}`, eventData());
    expect((await request(app).get(event.imageUrl)).status).toBe(200);
    const changed = { ...image, contentType: 'image/jpeg', base64: Buffer.from([255, 216, 255, 224, 0, 2, 255, 217]).toString('base64') };
    expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...eventData(), image: changed })).status).toBe(200);
    downloaded = await request(app).get(event.imageUrl);
    expect(downloaded.headers['content-type']).toMatch(/^image\/jpeg/);
    expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...eventData(), image: null })).status).toBe(200);
    expect((await request(app).get(event.imageUrl)).status).toBe(404);
  });
  it('görsel türü, imzası, boyutu ve yetkisi doğrulanır', async () => {
    const attempt = image => send(admin, 'post', '/api/admin/events', { ...eventData(), image });
    expect((await attempt({ contentType: 'image/svg+xml', base64: Buffer.from('<svg/>').toString('base64') })).status).toBe(400);
    expect((await attempt({ contentType: 'image/png', base64: Buffer.from('not-an-image').toString('base64') })).status).toBe(400);
    expect((await attempt({ contentType: 'image/png', base64: Buffer.alloc(2 * 1024 * 1024 + 1).toString('base64') })).status).toBe(400);
    expect((await attempt({ contentType: 'image/png', base64: 'a'.repeat(4 * 1024 * 1024) })).status).toBe(413);
    expect((await send(user, 'post', '/api/admin/events', eventData())).status).toBe(403);
    expect(await system.models.Event.countDocuments()).toBe(0);
  });
  it('kaldırılmış etkinliğin görselini yalnız admin okuyabilir', async () => {
    const result = await send(admin, 'post', '/api/admin/events', { ...eventData(), image: { contentType: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=' } });
    const event = result.body;
    await send(admin, 'post', `/api/admin/events/${event.id}/cancel`);
    expect((await request(app).get(event.imageUrl)).status).toBe(404);
    expect((await user.agent.get(event.imageUrl)).status).toBe(404);
    expect((await admin.agent.get(event.imageUrl)).status).toBe(200);
  });
});
