import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createSystem } from '../../src/composition/create-system.js';
import { createApp } from '../../src/http/app.js';
import { passwords } from '../../src/infrastructure/auth/passwords.js';
import { seedTemplates } from '../../src/infrastructure/mongo/template-fixtures.js';
import { seatsForPlan } from '../../../shared/seating.js';
import { seedAssignedDemo } from '../../src/infrastructure/mongo/demo-event.js';
import { demoFixtures, seedDemoFixtures } from '../../src/infrastructure/mongo/demo-fixtures.js';

const uri = process.env.TEST_MONGODB_URI;
if (uri && !/^event_ticket_manager_test(?:_|$)/.test(new URL(uri).pathname.slice(1))) throw new Error('Güvenli test DB adı gerekiyor.');
const origin = 'http://localhost:5173';
const password = 'seating-test-password';
let system, app, admin, user, other, now;
const send = (client, method, path, body = {}) => client.agent[method](path).set('Origin', origin).set('x-csrf-token', client.csrf).send(body);
const hold = (client, event, seatIds) => send(client, 'put', `/api/events/${event.id}/hold`, { seatIds });
const confirm = (client, event, holdId, key = randomUUID(), holdRevision = 0) => send(client, 'post', '/api/reservations', { eventId: event.id, holdId, holdRevision }).set('idempotency-key', key);
const base = () => ({ title: 'Bloklu etkinlik', description: 'Blok fiyatları ve koltuk seçimlerini doğrulayan örnek etkinlik.', category: 'Spor', location: 'Demo Spor Alanı', startsAt: new Date(now.getTime() + 86400000).toISOString() });
async function login(email) {
  const agent = request.agent(app);
  const token = (await agent.get('/api/auth/csrf')).body.token;
  const result = await agent.post('/api/auth/login').set('x-csrf-token', token).send({ email, password });
  expect(result.status).toBe(200);
  return { agent, csrf: result.body.csrfToken, user: result.body.user };
}
async function assigned(category = 'Spor') {
  const template = (await system.repositories.templates.list(category))[0];
  const input = { ...base(), category, bookingMode: 'assigned', templateId: template.id,
    blockPrices: template.blocks.map(b => ({ blockId: b.id, priceMinor: b.id === 'A' ? 100000 : b.id === 'J' ? 50000 : 75000, description: b.name + ' açıklaması' })) };
  const result = await send(admin, 'post', '/api/admin/events', input);
  expect(result.status).toBe(201);
  return { event: result.body, input };
}

describe.skipIf(!uri)('Bloklar, fiyatlandırma ve geçici koltuk tutma', () => {
  beforeAll(async () => { now = new Date(); system = await createSystem(uri, { clock: () => new Date(now) }); });
  beforeEach(async () => {
    now = new Date();
    for (const model of Object.values(system.models)) await model.deleteMany({});
    await seedTemplates(system.repositories.templates);
    const passwordHash = await passwords.hash(password);
    await system.models.User.insertMany([
      { name: 'Admin', email: 'seat-admin@example.test', passwordHash, role: 'admin' },
      { name: 'User', email: 'seat-user@example.test', passwordHash, role: 'user' },
      { name: 'Other', email: 'seat-other@example.test', passwordHash, role: 'user' },
    ]);
    app = createApp({ system, secret: 'seating-integration-secret-over-32-characters', origin });
    admin = await login('seat-admin@example.test'); user = await login('seat-user@example.test'); other = await login('seat-other@example.test');
  });
  afterAll(async () => { await system?.close(); });

  it('public liste ve rezervasyon aynı dışarıdan verilen başlangıç saatini kullanır', async () => {
    const { event } = await assigned();
    now = new Date(new Date(event.startsAt).getTime() - 1);
    expect((await request(app).get('/api/events')).body.items.map(item => item.id)).toContain(event.id);
    const held = (await hold(user, event, ['A-R1-S1'])).body;
    now = new Date(event.startsAt);
    expect((await request(app).get('/api/events')).body.items).toEqual([]);
    expect((await confirm(user, event, held.id)).body.error.code).toBe('EVENT_STARTED');
    expect((await admin.agent.get('/api/admin/events')).body.items.map(item => item.id)).toContain(event.id);
  });

  it('aktif tutma ve rezervasyon geçmişi mekânı kilitler; admin detayı kilidi açıklar', async () => {
    const { event, input } = await assigned();
    let detail = (await admin.agent.get(`/api/admin/events/${event.id}`)).body;
    expect(detail.editRestrictions).toMatchObject({ locked: false, editable: true });
    const held = (await hold(user, event, ['A-R1-S1'])).body;
    detail = (await admin.agent.get(`/api/admin/events/${event.id}`)).body;
    expect(detail.editRestrictions).toMatchObject({ locked: true, reason: 'active-hold' });
    await expect(system.events.update(admin.user, event.id, { ...input, location: 'Yeni mekân' })).rejects.toMatchObject({ code: 'EVENT_LOCKED', status: 409 });
    const reservation = (await confirm(user, event, held.id)).body;
    expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, location: 'Yeni mekân' })).body.error.code).toBe('EVENT_LOCKED');
    expect((await system.repositories.events.get(event.id)).location).toBe(event.location);
    expect((await system.repositories.reservations.get(reservation.id)).location).toBe(event.location);
    await send(user, 'post', `/api/reservations/${reservation.id}/cancel`);
    expect((await admin.agent.get(`/api/admin/events/${event.id}`)).body.editRestrictions.reason).toBe('reservation-history');
    expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, location: 'Yeni mekân' })).body.error.code).toBe('EVENT_LOCKED');
  });
  it.each([0, 1000])('başlangıçtan %i ms sonra arşivleme satış geçmişini korur, iptal/iade üretmez', async offset => {
    const { event } = await assigned();
    const held = (await hold(user, event, ['A-R1-S1'])).body;
    const reservation = (await confirm(user, event, held.id)).body;
    await hold(other, event, ['J-R1-S1']);
    now = new Date(new Date(event.startsAt).getTime() + offset);
    expect((await send(admin, 'post', `/api/admin/events/${event.id}/cancel`, { reason: 'Geç iptal' })).body.error.code).toBe('EVENT_STARTED');
    const result = await send(admin, 'delete', `/api/admin/events/${event.id}`, { reason: 'Arşive alındı' });
    expect(result.body).toEqual({ removed: true, cancelled: false, archived: true });
    expect((await send(admin, 'delete', `/api/admin/events/${event.id}`, { reason: 'Tekrar' })).body).toEqual(result.body);
    const current = await system.repositories.reservations.get(reservation.id);
    expect(current.status).toBe('confirmed');
    expect(current.seats).toEqual(reservation.seats);
    expect(current.cancelledAt).toBeUndefined();
    const archived = await system.repositories.events.get(event.id);
    expect(archived.status).toBe('removed');
    expect(archived.ticketTypes[0].reserved).toBe(1);
    expect(await system.models.SeatAllocation.countDocuments({ status: 'reserved' })).toBe(1);
    expect(await system.models.SeatAllocation.countDocuments({ status: 'held' })).toBe(0);
    expect(await system.models.SeatHold.countDocuments({ status: 'active' })).toBe(0);
    expect(await system.models.Notification.countDocuments()).toBe(0);
    expect((await request(app).get(`/api/events/${event.id}`)).status).toBe(404);
    expect((await admin.agent.get(`/api/admin/events/${event.id}`)).body.editRestrictions.editable).toBe(false);
  });
  it('başlamış rezervasyonsuz etkinlik de fiziksel silinmeden arşivlenir', async () => {
    const { event } = await assigned();
    now = new Date(event.startsAt);
    expect((await send(admin, 'delete', `/api/admin/events/${event.id}`)).body.archived).toBe(true);
    expect((await system.repositories.events.get(event.id)).status).toBe('removed');
    expect(await system.models.Notification.countDocuments()).toBe(0);
  });

  it('temiz seed iki koltuk seçimsiz ve altı koltuklu etkinlik oluşturur; tekrarı düzenlemeleri korur', async () => {
    expect((await seedDemoFixtures(system, admin.user, now)).created).toBe(7);
    await seedAssignedDemo(system, admin.user, now);
    expect(await system.models.Event.countDocuments({ bookingMode: 'quantity' })).toBe(2);
    expect(await system.models.Event.countDocuments({ bookingMode: 'assigned' })).toBe(6);
    const quantity = await system.models.Event.find({ bookingMode: 'quantity' });
    expect(quantity.map(e => e.title).sort()).toEqual(['Seramikle ilk temas', 'Çağdaş bakışlar'].sort());
    const event = await system.models.Event.findOne({ title: demoFixtures[0][0] });
    expect(event.seatingPlan.key).toBe('music-v1');
    expect(new Set(event.ticketTypes.map(t => t.priceMinor)).size).toBeGreaterThan(1);
    await system.models.Event.updateOne({ _id: event.id }, { $set: { description: 'Düzenlenmiş demo açıklaması', 'image.url': 'https://images.pexels.com/photos/613813/pexels-photo-613813.jpeg' } });
    expect(await seedDemoFixtures(system, admin.user, now)).toEqual({ created: 0, converted: 0, skipped: [] });
    expect(await system.models.Event.countDocuments()).toBe(8);
    const current = await system.repositories.events.get(event.id);
    expect(current.description).toBe('Düzenlenmiş demo açıklaması');
    expect(current.imageInfo).toMatchObject({ source: 'external', url: expect.stringContaining('613813') });
  });
  it('eski boş demo koltukluya dönüşür; rezervasyon geçmişi ve geçmiş tarihli kayıt korunur', async () => {
    const legacy = async index => system.repositories.events.create({ ...base(), title: demoFixtures[index][0], ticketTypes: [{ name: 'Eski giriş', priceMinor: 25000, capacity: 80 }] });
    const blocked = await legacy(0);
    await system.reservations.create(user.user, { eventId: blocked.id, ticketTypeId: blocked.ticketTypes[0].id, quantity: 1 }, randomUUID());
    const convertible = await legacy(3);
    await system.models.Event.updateOne({ _id: convertible.id }, { $set: { 'image.url': 'https://images.pexels.com/photos/613813/pexels-photo-613813.jpeg' } });
    const past = await legacy(5);
    await system.models.Event.updateOne({ _id: past.id }, { $set: { startsAt: new Date(now.getTime() - 1000) } });
    const result = await seedDemoFixtures(system, admin.user, now);
    expect(result.converted).toBe(1);
    expect(result.skipped.sort()).toEqual([blocked.title, past.title].sort());
    const current = await system.repositories.events.get(convertible.id);
    expect(current.bookingMode).toBe('assigned');
    expect(current.description).toBe(convertible.description);
    expect(current.imageInfo).toMatchObject({ source: 'external', url: expect.stringContaining('613813') });
    expect((await system.repositories.events.get(blocked.id)).bookingMode).toBe('quantity');
    expect((await system.repositories.events.get(blocked.id)).ticketTypes[0].reserved).toBe(1);
    expect((await system.repositories.events.get(past.id)).bookingMode).toBe('quantity');
    expect(await system.models.Reservation.countDocuments()).toBe(1);
  });

  it('iki sekmede değişen tutma eski revision ile kesinleşmez; hiçbir yanlış koltuk satılmaz', async () => {
    const { event } = await assigned();
    const first = await system.seating.hold(user.user, event.id, ['A-R1-S1']);
    const second = await system.seating.hold(user.user, event.id, ['A-R1-S2']);
    expect(second.id).toBe(first.id);
    expect(second.revision).toBe(first.revision + 1);
    expect(second.expiresAt).toEqual(first.expiresAt);
    const key = randomUUID();
    const stale = { eventId: event.id, holdId: first.id, holdRevision: first.revision };
    await expect(system.reservations.create(user.user, stale, key)).rejects.toMatchObject({ code: 'HOLD_CHANGED', status: 409 });
    expect((await confirm(user, event, first.id, key, first.revision)).body.error.code).toBe('HOLD_CHANGED');
    expect(await system.models.Reservation.countDocuments()).toBe(0);
    expect(await system.models.SeatAllocation.countDocuments({ status: 'reserved' })).toBe(0);
    expect((await system.repositories.events.get(event.id)).ticketTypes.every(t => t.reserved === 0)).toBe(true);
    expect((await system.repositories.holds.get(first.id)).status).toBe('active');
    const result = await confirm(user, event, second.id, key, second.revision);
    expect(result.status).toBe(201);
    expect(result.body.seats.map(s => s.id)).toEqual(['A-R1-S2']);
    expect((await confirm(user, event, second.id, key, second.revision)).body.id).toBe(result.body.id);
    expect((await confirm(user, event, first.id, key, first.revision)).body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });
  it('aynı seçim revision artırmaz; A1 → A2 → A1 eski onayı geçerli kılmaz; sürümsüz istek reddedilir', async () => {
    const { event } = await assigned();
    const first = (await hold(user, event, ['A-R1-S1'])).body;
    await system.models.SeatHold.collection.updateOne({ _id: new system.models.SeatHold.base.Types.ObjectId(first.id) }, { $unset: { revision: '' } });
    expect((await user.agent.get(`/api/events/${event.id}/seats`)).body.hold.revision).toBe(0);
    expect((await hold(user, event, ['A-R1-S1'])).body.revision).toBe(first.revision);
    await hold(user, event, ['A-R1-S2']);
    const back = (await hold(user, event, ['A-R1-S1'])).body;
    expect(back.revision).toBe(first.revision + 2);
    expect((await confirm(user, event, first.id)).body.error.code).toBe('HOLD_CHANGED');
    for (const extra of [{}, { holdRevision: -1 }, { holdRevision: 0.5 }, { holdRevision: '0' }]) {
      expect((await send(user, 'post', '/api/reservations', { eventId: event.id, holdId: first.id, ...extra }).set('idempotency-key', randomUUID())).status).toBe(400);
    }
    expect(await system.models.Reservation.countDocuments()).toBe(0);
  });
  it('seçim güncellemesiyle yarışan kesinleştirme yalnız onaylanan koltuğu satabilir', async () => {
    const { event } = await assigned();
    const first = (await hold(user, event, ['A-R1-S1'])).body;
    const [changed, confirmed] = await Promise.all([hold(user, event, ['A-R1-S2']), confirm(user, event, first.id)]);
    expect(changed.status).toBe(200);
    if (confirmed.status === 201) expect(confirmed.body.seats.map(s => s.id)).toEqual(['A-R1-S1']);
    else expect(confirmed.body.error.code).toBe('HOLD_CHANGED');
    expect(await system.models.SeatAllocation.countDocuments({ seatId: 'A-R1-S2', status: 'reserved' })).toBe(0);
  });
  it('seed hazır koltuklu demo ve blok fiyatları ekler; tekrarı düzenlenmiş kaydı değiştirmez', async () => {
    const saved = await seedAssignedDemo(system, admin.user, now);
    expect(saved.bookingMode).toBe('assigned');
    expect(saved.ticketTypes.find(t => t.blockId === 'A').priceMinor).toBe(100000);
    expect(saved.ticketTypes.find(t => t.blockId === 'J').priceMinor).toBe(50000);
    expect(seatsForPlan(saved.seatingPlan)).toHaveLength(500);
    await system.models.Event.updateOne({ _id: saved.id }, { $set: { description: 'Kullanıcının düzenlediği demo açıklaması.' } });
    await seedAssignedDemo(system, admin.user, now);
    expect(await system.models.Event.countDocuments()).toBe(1);
    expect((await system.repositories.events.get(saved.id)).description).toBe('Kullanıcının düzenlediği demo açıklaması.');
  });

  it('altı kategori şablonu doğru kapasiteyle eklenir; seed tekrarı kopyalamaz', async () => {
    await seedTemplates(system.repositories.templates);
    const result = await request(app).get('/api/seating-templates');
    expect(result.body).toHaveLength(6);
    expect(Object.fromEntries(result.body.map(t => [t.category, seatsForPlan(t).length]))).toEqual({ Müzik: 192, Teknoloji: 96, Sanat: 54, Sahne: 144, Atölye: 32, Spor: 500 });
    for (const template of result.body) expect(new Set(seatsForPlan(template).map(s => s.id)).size).toBe(seatsForPlan(template).length);
  });
  it('aynı koltuğu eşzamanlı isteyen iki kullanıcıdan yalnız biri tutabilir', async () => {
    const { event } = await assigned();
    const responses = await Promise.all([hold(user, event, ['A-R1-S1']), hold(other, event, ['A-R1-S1'])]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    expect(responses.find(r => r.status === 409).body.error.code).toBe('SEAT_UNAVAILABLE');
    expect(await system.models.SeatAllocation.countDocuments()).toBe(1);
    expect(await system.models.Reservation.countDocuments()).toBe(0);
    expect((await system.repositories.events.get(event.id)).ticketTypes[0].reserved).toBe(0);
  });
  it('5 dakika dolar dolmaz koltuk başka kullanıcıya açılır; eski tutma kesinleşmez', async () => {
    const { event } = await assigned();
    const saved = (await hold(user, event, ['A-R1-S1'])).body;
    expect(new Date(saved.expiresAt).getTime() - now.getTime()).toBe(300000);
    now = new Date(now.getTime() + 300000);
    const availability = (await request(app).get(`/api/events/${event.id}/seats`)).body;
    expect(availability.seats).toEqual([]);
    expect((await hold(other, event, ['A-R1-S1'])).status).toBe(200);
    expect((await confirm(user, event, saved.id)).body.error.code).toBe('HOLD_EXPIRED');
    expect(await system.models.Reservation.countDocuments()).toBe(0);
  });
  it('yenileme, tekrar tutma ve seçim güncellemesi süreyi uzatmaz; başka hesap tutmayı kullanamaz', async () => {
    const { event } = await assigned();
    const first = (await hold(user, event, ['A-R1-S1'])).body;
    now = new Date(now.getTime() + 60000);
    const reloaded = (await user.agent.get(`/api/events/${event.id}/seats`)).body;
    expect(reloaded.hold.id).toBe(first.id);
    expect(reloaded.hold.expiresAt).toBe(first.expiresAt);
    const repeated = (await hold(user, event, ['A-R1-S1'])).body;
    const updated = (await hold(user, event, ['A-R1-S2', 'J-R1-S1'])).body;
    expect(repeated.id).toBe(first.id);
    expect(updated.id).toBe(first.id);
    expect(updated.expiresAt).toBe(first.expiresAt);
    expect((await confirm(other, event, first.id)).status).toBe(404);
    const publicState = (await other.agent.get(`/api/events/${event.id}/seats`)).body;
    expect(publicState.hold).toBeNull();
    expect(JSON.stringify(publicState)).not.toContain(user.user.id);
    expect((await hold(other, event, ['A-R1-S1'])).status).toBe(200);
  });
  it('çoklu seçimde bir koltuk doluysa tüm tutma geri alınır, önceki tutma korunur', async () => {
    const { event } = await assigned();
    const first = (await hold(user, event, ['A-R1-S1'])).body;
    await hold(other, event, ['A-R1-S2']);
    const failure = await hold(user, event, ['A-R1-S2', 'A-R1-S3']);
    expect(failure.status).toBe(409);
    const current = await system.repositories.holds.current(user.user.id, event.id);
    expect(current.id).toBe(first.id);
    expect(current.seatIds).toEqual(['A-R1-S1']);
    expect(await system.models.SeatAllocation.countDocuments({ seatId: 'A-R1-S3' })).toBe(0);
  });
  it('farklı bloklar doğru fiyatlanır; tekrar kesinleştirme tek rezervasyon üretir', async () => {
    const { event } = await assigned();
    const saved = (await hold(user, event, ['A-R1-S1', 'A-R1-S2', 'J-R1-S1'])).body;
    expect(saved.totalMinor).toBe(250000);
    const key = randomUUID();
    const responses = await Promise.all([confirm(user, event, saved.id, key), confirm(user, event, saved.id, key)]);
    expect(responses.every(r => r.status === 201)).toBe(true);
    expect(responses[0].body.id).toBe(responses[1].body.id);
    const reservation = responses[0].body;
    expect(reservation.seats).toHaveLength(3);
    expect(reservation.lineItems.map(l => [l.blockId, l.quantity, l.unitPriceMinor])).toEqual([['A', 2, 100000], ['J', 1, 50000]]);
    expect(reservation.lineItems[0].description).toBe('A Blok açıklaması');
    expect(await system.models.SeatAllocation.countDocuments({ status: 'reserved' })).toBe(3);
    expect((await hold(other, event, ['A-R1-S1'])).status).toBe(409);
    expect((await confirm(user, event, saved.id)).status).toBe(409);
    expect(await system.models.Reservation.countDocuments()).toBe(1);
  });
  it('kullanıcı iptali tüm blokları bir kez iade eder ve koltuklar yeniden tutulabilir', async () => {
    const { event } = await assigned();
    const saved = (await hold(user, event, ['A-R1-S1', 'J-R1-S1'])).body;
    const reservation = (await confirm(user, event, saved.id)).body;
    const cancel = () => send(user, 'post', `/api/reservations/${reservation.id}/cancel`);
    expect((await cancel()).status).toBe(200); expect((await cancel()).status).toBe(200);
    expect((await system.repositories.events.get(event.id)).ticketTypes.every(t => t.reserved === 0)).toBe(true);
    expect(await system.models.Notification.countDocuments()).toBe(1);
    expect(await system.models.SeatAllocation.countDocuments()).toBe(0);
    expect((await hold(other, event, ['A-R1-S1', 'J-R1-S1'])).status).toBe(200);
  });
  it('etkinlik iptali hem satışları hem geçici tutmaları kapatır', async () => {
    const { event } = await assigned();
    const mine = (await hold(user, event, ['A-R1-S1'])).body;
    await confirm(user, event, mine.id);
    await hold(other, event, ['J-R1-S1']);
    const result = await send(admin, 'post', `/api/admin/events/${event.id}/cancel`, { reason: 'Test iptali' });
    expect(result.status).toBe(200);
    expect(await system.models.SeatAllocation.countDocuments()).toBe(0);
    expect(await system.models.SeatHold.countDocuments({ status: 'active' })).toBe(0);
    expect(await system.models.Reservation.countDocuments({ status: 'confirmed' })).toBe(0);
    expect(await system.models.Notification.countDocuments()).toBe(1);
  });
  it('yalnız geçici tutması olan etkinlik gerekçesiz silinir ve artık tahsis bırakmaz', async () => {
    const { event } = await assigned(); await hold(user, event, ['A-R1-S1']);
    expect((await send(admin, 'delete', `/api/admin/events/${event.id}`)).status).toBe(200);
    expect(await system.models.Event.countDocuments()).toBe(0);
    expect(await system.models.SeatAllocation.countDocuments()).toBe(0);
    expect(await system.models.SeatHold.countDocuments({ status: 'active' })).toBe(0);
  });
  it('aktif tutma fiyat/model/tarihi kilitler; açıklama değişebilir; şablon düzenlemesi etkinliği etkilemez', async () => {
    const { event, input } = await assigned();
    await hold(user, event, ['A-R1-S1']);
    expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, blockPrices: input.blockPrices.map(p => ({ ...p, priceMinor: p.priceMinor + 100 })) })).body.error.code).toBe('EVENT_LOCKED');
    const update = await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, blockPrices: input.blockPrices.map(p => ({ ...p, description: 'Güncel açıklama' })) });
    expect(update.status).toBe(200);
    await system.models.SeatingTemplate.updateOne({ _id: input.templateId }, { $set: { 'blocks.0.rows': 99 } });
    const current = await system.repositories.events.get(event.id);
    expect(current.seatingPlan.blocks[0].rows).toBe(5);
    const savedHold = await system.repositories.holds.current(user.user.id, event.id);
    expect(savedHold.lineItems[0].description).toBe('A Blok açıklaması');
    now = new Date(now.getTime() + 300000);
    expect((await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, blockPrices: input.blockPrices.map(p => ({ ...p, priceMinor: 100 })) })).status).toBe(200);
  });
  it('tutma bırakma tekrarlanabilir ve yalnız oturum sahibinin koltuklarını bırakır', async () => {
    const { event } = await assigned();
    const first = (await hold(user, event, ['A-R1-S1'])).body;
    await send(other, 'delete', `/api/events/${event.id}/hold`);
    expect((await system.repositories.holds.get(first.id)).status).toBe('active');
    await send(user, 'delete', `/api/events/${event.id}/hold`); await send(user, 'delete', `/api/events/${event.id}/hold`);
    expect(await system.models.SeatAllocation.countDocuments()).toBe(0);
    expect((await hold(other, event, ['A-R1-S1'])).status).toBe(200);
  });
  it('geçersiz/mükerrer seçim, eksik fiyat ve girişsiz tutma reddedilir', async () => {
    const { event, input } = await assigned();
    expect((await hold(user, event, ['A-R1-S1', 'A-R1-S1'])).body.error.code).toBe('INVALID_SELECTION');
    expect((await hold(user, event, ['A-R99-S99'])).body.error.code).toBe('INVALID_SELECTION');
    expect((await send(admin, 'post', '/api/admin/events', { ...input, blockPrices: input.blockPrices.slice(1) })).body.error.code).toBe('INVALID_BLOCK_PRICES');
    expect((await request(app).put(`/api/events/${event.id}/hold`).send({ seatIds: ['A-R1-S1'] })).status).toBe(403);
  });
  it('aynı yerleşim farklı kategorilerde kullanılabilir; kategori değişince tutma ve fiyatlar korunur', async () => {
    const { event, input } = await assigned('Sahne');
    const concert = await send(admin, 'post', '/api/admin/events', { ...input, category: 'Müzik' });
    expect(concert.status).toBe(201);
    expect(concert.body.category).toBe('Müzik');
    expect(concert.body.seatingPlan.templateId).toBe(event.seatingPlan.templateId);
    expect(concert.body.ticketTypes.map(t => t.priceMinor)).toEqual(event.ticketTypes.map(t => t.priceMinor));
    const held = (await hold(user, event, ['A-R1-S1'])).body;
    const edited = await send(admin, 'patch', `/api/admin/events/${event.id}`, { ...input, category: 'Teknoloji' });
    expect(edited.status).toBe(200);
    expect(edited.body.category).toBe('Teknoloji');
    expect(edited.body.seatingPlan).toEqual(event.seatingPlan);
    expect(edited.body.ticketTypes).toEqual(event.ticketTypes);
    expect((await system.repositories.holds.get(held.id)).status).toBe('active');
  });
  it('5 adet ve 2 tür sınırları kalkar; koltuk seçimsiz bilet açıklaması saklanır', async () => {
    const result = await send(admin, 'post', '/api/admin/events', { ...base(), bookingMode: 'quantity', ticketTypes: Array.from({ length: 4 }, (_, i) => ({ name: 'Bilet ' + i, description: 'Bilet açıklaması ' + i, priceMinor: 1000 * (i + 1), capacity: 100 })) });
    expect(result.status).toBe(201);
    const event = result.body;
    const booking = await send(user, 'post', '/api/reservations', { eventId: event.id, ticketTypeId: event.ticketTypes[0].id, quantity: 12 }).set('idempotency-key', randomUUID());
    expect(booking.status).toBe(201);
    expect(booking.body.quantity).toBe(12);
    expect(booking.body.lineItems[0].description).toBe('Bilet açıklaması 0');
  });
  it('kesinleştirme son adımda hata verirse rezervasyon, sayımlar ve tahsis birlikte geri alınır', async () => {
    const { event } = await assigned();
    const saved = (await hold(user, event, ['A-R1-S1', 'J-R1-S1'])).body;
    const original = system.models.SeatAllocation.updateMany;
    system.models.SeatAllocation.updateMany = async () => { throw new Error('Injected confirmation failure'); };
    try { expect((await confirm(user, event, saved.id)).status).toBe(500); }
    finally { system.models.SeatAllocation.updateMany = original; }
    expect(await system.models.Reservation.countDocuments()).toBe(0);
    expect(await system.models.SeatAllocation.countDocuments({ status: 'held' })).toBe(2);
    expect((await system.repositories.holds.get(saved.id)).status).toBe('active');
    expect((await system.repositories.events.get(event.id)).ticketTypes.every(t => t.reserved === 0)).toBe(true);
    expect((await confirm(user, event, saved.id)).status).toBe(201);
  });
  it('etkinlik iptaliyle kesinleştirme yarışında aktif satış veya tutma kalmaz', async () => {
    const { event } = await assigned();
    const saved = (await hold(user, event, ['A-R1-S1'])).body;
    const results = await Promise.all([
      confirm(user, event, saved.id),
      send(admin, 'post', `/api/admin/events/${event.id}/cancel`, { reason: 'Program iptali' }),
    ]);
    expect(results[1].status).toBe(200);
    expect([201, 409]).toContain(results[0].status);
    expect(await system.models.SeatAllocation.countDocuments()).toBe(0);
    expect(await system.models.Reservation.countDocuments({ status: 'confirmed' })).toBe(0);
    expect(await system.models.SeatHold.countDocuments({ status: 'active' })).toBe(0);
  });
  it('eski model alanları olmayan etkinlik ve rezervasyon iptal edilebilir', async () => {
    const created = await system.repositories.events.create({ ...base(), ticketTypes: [{ name: 'Eski bilet', priceMinor: 1000, capacity: 10, reserved: 1 }] });
    await system.models.Event.collection.updateOne({ _id: new system.models.Event.base.Types.ObjectId(created.id) }, { $unset: { bookingMode: '', seatingPlan: '' } });
    const reservation = await system.repositories.reservations.create({ userId: user.user.id, eventId: created.id, ticketTypeId: created.ticketTypes[0].id,
      eventTitle: created.title, startsAt: created.startsAt, ticketName: 'Eski bilet', quantity: 1, unitPriceMinor: 1000,
      subtotalMinor: 1000, discountMinor: 0, totalMinor: 1000, currency: 'TRY', status: 'confirmed', requestKey: randomUUID() });
    await system.models.Reservation.collection.updateOne({ _id: new system.models.Reservation.base.Types.ObjectId(reservation.id) }, { $unset: { bookingMode: '', lineItems: '', seats: '' } });
    expect((await send(user, 'post', `/api/reservations/${reservation.id}/cancel`)).status).toBe(200);
    expect((await system.repositories.events.get(created.id)).ticketTypes[0].reserved).toBe(0);
    expect(await system.models.Notification.countDocuments()).toBe(1);
  });
});
