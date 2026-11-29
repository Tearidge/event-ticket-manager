import { describe, expect, it, vi } from 'vitest';
import { standardPrice } from '../../src/services/pricing.js';
import { createReservationService } from '../../src/services/reservations.js';
import { createEventService } from '../../src/services/events.js';
import { passwords } from '../../src/infrastructure/auth/passwords.js';

const actor = { id: 'user-1', role: 'user' };
const admin = { id: 'admin-1', role: 'admin' };
const now = new Date('2027-01-01T12:00:00Z');
const event = () => ({ id: 'event-1', title: 'Konser', startsAt: new Date('2027-02-01T12:00:00Z'), status: 'active', ticketTypes: [{ id: 'ticket-1', name: 'Genel', priceMinor: 12550, reserved: 0, capacity: 10 }] });
function fixture({ storedEvent = event(), prior = null, quote = standardPrice } = {}) {
  const repos = {
    events: { get: vi.fn(async () => storedEvent), allocate: vi.fn(async () => true), release: vi.fn(), update: vi.fn(async (id, input) => input), finish: vi.fn(), remove: vi.fn() },
    reservations: { findByKey: vi.fn(async () => prior), create: vi.fn(async data => ({ id: 'r-1', ...data })), get: vi.fn(), cancel: vi.fn(), listForUser: vi.fn(), listForEvent: vi.fn(async () => []), cancelForEvent: vi.fn(), hasForEvent: vi.fn(async () => false) },
    notifications: { add: vi.fn() },
  };
  const deps = { ...repos, runInTransaction: work => work(repos), calculatePrice: quote, clock: () => now };
  return { repos, service: createReservationService(deps), events: createEventService(deps) };
}
const input = { eventId: 'event-1', ticketTypeId: 'ticket-1', quantity: 2 };
const key = 'reservation-test-key-001';

describe('Fiyat sözleşmesi', () => {
  it('kuruş cinsinden kayıpsız hesaplar', () => expect(standardPrice({ unitPriceMinor: 12550, quantity: 3, currency: 'TRY' })).toEqual({ subtotalMinor: 37650, discountMinor: 0, totalMinor: 37650, currency: 'TRY' }));
  it.each([
    { unitPriceMinor: -1, quantity: 1, currency: 'TRY' },
    { unitPriceMinor: 1.5, quantity: 1, currency: 'TRY' },
    { unitPriceMinor: 100, quantity: -1, currency: 'TRY' },
    { unitPriceMinor: 100, quantity: 0, currency: 'TRY' },
    { unitPriceMinor: 100, quantity: 1, currency: 'EUR' },
    { unitPriceMinor: Number.MAX_SAFE_INTEGER, quantity: 5, currency: 'TRY' },
  ])('geçersiz fiyat girdisini reddeder: %o', data => expect(() => standardPrice(data)).toThrow(expect.objectContaining({ code: 'INVALID_PRICING_INPUT' })));
});
describe('Altyapıdan bağımsız rezervasyon', () => {
  it('hesaplanan fiyatı kaydeder', async () => {
    const { service, repos } = fixture();
    const result = await service.create(actor, input, key);
    expect(result.totalMinor).toBe(25100);
    expect(repos.events.allocate).toHaveBeenCalledWith('event-1', 'ticket-1', 2, now);
  });
  it('yeni fiyatlayıcı servisi değiştirmeden kullanılabilir', async () => {
    const discounted = data => ({ ...standardPrice(data), discountMinor: 1000, totalMinor: 24100 });
    const { service } = fixture({ quote: discounted });
    expect((await service.create(actor, input, key)).totalMinor).toBe(24100);
  });
  it('giriş yapmadan rezervasyon oluşturulmaz', async () => {
    await expect(fixture().service.create(null, input, key)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
  it.each([0, -1, 1.5])('geçersiz adet: %s', async quantity => {
    await expect(fixture().service.create(actor, { ...input, quantity }, key)).rejects.toMatchObject({ code: 'INVALID_QUANTITY' });
  });
  it.each(['cancelled', 'removed'])('kapalı etkinlik: %s', async status => {
    await expect(fixture({ storedEvent: { ...event(), status } }).service.create(actor, input, key)).rejects.toMatchObject({ code: 'EVENT_INACTIVE' });
  });
  it('başlangıç anında rezervasyon kapanır', async () => {
    await expect(fixture({ storedEvent: { ...event(), startsAt: now } }).service.create(actor, input, key)).rejects.toMatchObject({ code: 'EVENT_STARTED' });
  });
  it('kontenjan yoksa kayıt oluşturmaz', async () => {
    const { service, repos } = fixture();
    repos.events.allocate.mockResolvedValue(false);
    await expect(service.create(actor, input, key)).rejects.toMatchObject({ code: 'INSUFFICIENT_CAPACITY' });
    expect(repos.reservations.create).not.toHaveBeenCalled();
  });
  it('tekrar isteği eski sonucu döndürür; farklı içerik reddedilir', async () => {
    const { service, repos } = fixture({ prior: { id: 'r-1', ...input } });
    expect((await service.create(actor, input, key)).id).toBe('r-1');
    expect(repos.events.allocate).not.toHaveBeenCalled();
    await expect(service.create(actor, { ...input, quantity: 3 }, key)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });
  it('başka kullanıcının rezervasyonu iptal edilemez', async () => {
    const { service, repos } = fixture();
    repos.reservations.get.mockResolvedValue({ id: 'r-1', userId: 'other', status: 'confirmed' });
    await expect(service.cancel(actor, 'r-1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('tekrarlanan iptal yeniden kontenjan iade etmez', async () => {
    const { service, repos } = fixture();
    repos.reservations.get.mockResolvedValue({ id: 'r-1', userId: actor.id, status: 'cancelled' });
    await service.cancel(actor, 'r-1');
    expect(repos.events.release).not.toHaveBeenCalled();
    expect(repos.notifications.add).not.toHaveBeenCalled();
  });
});
describe('Etkinlik kuralları', () => {
  it('aktif rezervasyon yoksa gerekçesiz iptal edilir; geçmiş olması fark etmez', async () => {
    const { events, repos } = fixture();
    repos.reservations.hasForEvent.mockResolvedValue(true);
    await events.cancel(admin, 'event-1');
    expect(repos.events.finish).toHaveBeenCalledWith('event-1', 'cancelled', '', now);
    expect(repos.notifications.add).toHaveBeenCalledWith([]);
  });
  it('aktif rezervasyon varsa iptal gerekçesi zorunludur', async () => {
    const { events, repos } = fixture();
    repos.reservations.listForEvent.mockResolvedValue([{ id: 'r-1', status: 'confirmed' }]);
    await expect(events.cancel(admin, 'event-1')).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
    expect(repos.events.finish).not.toHaveBeenCalled();
  });
  it('user etkinlik oluşturamaz', async () => {
    await expect(fixture().events.create(actor, event())).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  it('rezervasyon varsa tarih ve fiyat korunur', async () => {
    const { events, repos } = fixture();
    repos.reservations.hasForEvent.mockResolvedValue(true);
    await expect(events.update(admin, 'event-1', { ...event(), startsAt: new Date('2027-03-01') })).rejects.toMatchObject({ code: 'EVENT_LOCKED' });
    await expect(events.update(admin, 'event-1', { ...event(), ticketTypes: [{ ...event().ticketTypes[0], priceMinor: 100 }] })).rejects.toMatchObject({ code: 'EVENT_LOCKED' });
  });
  it('rezervasyonlu silme gerekçe ister', async () => {
    const { events, repos } = fixture();
    repos.reservations.hasForEvent.mockResolvedValue(true);
    await expect(events.remove(admin, 'event-1', '')).rejects.toMatchObject({ code: 'REASON_REQUIRED' });
  });
  it('geçmişi olmayan etkinlik fiziksel silinir', async () => {
    const { events, repos } = fixture();
    await events.remove(admin, 'event-1');
    expect(repos.events.remove).toHaveBeenCalledWith('event-1');
  });
});
it('parola hash ve doğrulama sözleşmesi', async () => {
  const encoded = await passwords.hash('example-password');
  expect(encoded).not.toContain('example-password');
  expect(await passwords.verify('example-password', encoded)).toBe(true);
  expect(await passwords.verify('wrong', encoded)).toBe(false);
  expect(await passwords.verify('wrong', undefined)).toBe(false);
});
