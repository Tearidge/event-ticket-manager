import { describe, expect, it } from 'vitest';
import { standardPrice } from '../../src/services/pricing.js';
import { seatQuote } from '../../src/services/seating.js';
import { seatsForPlan } from '../../../shared/seating.js';

const event = {
  seatingPlan: { blocks: [
    { id: 'A', name: 'A Blok', rows: 2, seatsPerRow: 4 },
    { id: 'J', name: 'J Blok', rows: 2, seatsPerRow: 4 },
  ] },
  ticketTypes: [
    { id: 'ticket-a', blockId: 'A', name: 'A Blok', description: 'Ön bölüm', priceMinor: 100000 },
    { id: 'ticket-j', blockId: 'J', name: 'J Blok', description: 'Arka bölüm', priceMinor: 50000 },
  ],
};
describe('Altyapıdan bağımsız blok ve fiyat sözleşmeleri', () => {
  it('farklı blokların fiyat, açıklama ve adetlerini ayrı tutar', () => {
    const quote = seatQuote(event, ['A-R1-S1', 'A-R2-S2', 'J-R1-S4'], standardPrice);
    expect(quote.totalMinor).toBe(250000);
    expect(quote.lineItems.map(l => [l.name, l.quantity, l.description])).toEqual([['A Blok', 2, 'Ön bölüm'], ['J Blok', 1, 'Arka bölüm']]);
    expect(quote.seats[2]).toMatchObject({ blockId: 'J', row: 1, number: 4 });
  });
  it('blok tanımlarından benzersiz koltuklar üretir', () => {
    const seats = seatsForPlan(event.seatingPlan);
    expect(seats).toHaveLength(16);
    expect(new Set(seats.map(s => s.id)).size).toBe(16);
    expect(seats.at(-1).id).toBe('J-R2-S4');
  });
  it.each([[], ['A-R1-S1', 'A-R1-S1'], ['A-R9-S1'], ['B-R1-S1']])('geçersiz seçim: %j', seats => {
    expect(() => seatQuote(event, seats, standardPrice)).toThrow(expect.objectContaining({ code: 'INVALID_SELECTION' }));
  });
  it('adet başına 5 sınırı olmadan hesaplar', () => {
    expect(standardPrice({ lines: [{ quantity: 100, unitPriceMinor: 12550 }], currency: 'TRY' }).totalMinor).toBe(1255000);
  });
  it('kalemlerin toplamında tam sayı sınırını aşmayı reddeder', () => {
    expect(() => standardPrice({ lines: [{ quantity: 1, unitPriceMinor: Number.MAX_SAFE_INTEGER }, { quantity: 1, unitPriceMinor: 1 }], currency: 'TRY' })).toThrow(expect.objectContaining({ code: 'INVALID_PRICING_INPUT' }));
  });
  it('yeni fiyatlayıcı blok seçimi ve tahsis modelini değiştirmez', () => {
    const discount = input => { const quote = standardPrice(input); return { ...quote, discountMinor: 1000, totalMinor: quote.totalMinor - 1000 }; };
    expect(seatQuote(event, ['A-R1-S1', 'J-R1-S1'], discount)).toMatchObject({ subtotalMinor: 150000, discountMinor: 1000, totalMinor: 149000 });
  });
});
