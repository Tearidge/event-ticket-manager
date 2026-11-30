import { seatsForPlan } from '../../../shared/seating.js';
import { assertActiveFuture, fail, requireUser } from './errors.js';

export const HOLD_DURATION_MS = 5 * 60 * 1000;
const sameSeats = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
export function seatQuote(event, seatIds, calculatePrice) {
  if (!Array.isArray(seatIds) || !seatIds.length || new Set(seatIds).size !== seatIds.length) {
    fail('INVALID_SELECTION', 'Farklı koltuklardan en az birini seçin.');
  }
  const allSeats = new Map(seatsForPlan(event.seatingPlan).map(seat => [seat.id, seat]));
  const seats = seatIds.map(id => {
    const seat = allSeats.get(id);
    if (!seat) fail('INVALID_SELECTION', 'Seçilen koltuk bu etkinlikte bulunmuyor.');
    return seat;
  });
  const groups = new Map();
  for (const seat of seats) {
    const ticket = event.ticketTypes.find(t => t.blockId === seat.blockId);
    if (!ticket) fail('INVALID_SELECTION', 'Blok fiyatı bulunamadı.');
    const line = groups.get(ticket.id) ?? {
      ticketTypeId: ticket.id, blockId: ticket.blockId, name: ticket.name,
      description: ticket.description ?? '', unitPriceMinor: ticket.priceMinor, quantity: 0,
    };
    line.quantity++; groups.set(ticket.id, line);
  }
  const lineItems = [...groups.values()].map(line => ({ ...line, totalMinor: line.unitPriceMinor * line.quantity }));
  return { seats, lineItems, ...calculatePrice({ lines: lineItems, currency: 'TRY' }) };
}

/**
 * @param {Pick<import('../contracts/repositories.js').UnitOfWork, 'events'|'templates'|'holds'|'allocations'> & {
 * runInTransaction:import('../contracts/repositories.js').TransactionRunner,
 * calculatePrice:import('../contracts/repositories.js').PriceCalculator,
 * clock:import('../contracts/repositories.js').Clock}} dependencies
 */
export function createSeatingService({ events, templates, holds, allocations, runInTransaction, calculatePrice, clock }) {
  const seatedEvent = event => {
    assertActiveFuture(event, clock());
    if (event.bookingMode !== 'assigned') fail('NOT_SEATED', 'Bu etkinlikte koltuk seçimi bulunmuyor.', 409);
  };
  const publicHold = hold => {
    if (!hold || hold.status !== 'active' || new Date(hold.expiresAt) <= clock()) return null;
    const { userId, ...result } = hold;
    return { ...result, revision: hold.revision ?? 0, serverNow: clock() };
  };
  return {
    templates: category => templates.list(category),
    async availability(actor, eventId) {
      const event = await events.get(eventId);
      seatedEvent(event);
      const now = clock();
      const occupied = await allocations.active(eventId, now);
      const current = actor ? await holds.current(actor.id, eventId) : null;
      const mine = publicHold(current);
      return {
        serverNow: now, hold: mine,
        seats: occupied.map(item => ({ id: item.seatId,
          status: item.status === 'reserved' ? 'reserved' : item.holdId === mine?.id ? 'mine' : 'held',
        })),
      };
    },
    async hold(actor, eventId, seatIds) {
      requireUser(actor);
      return runInTransaction(async repos => {
        const now = clock();
        const event = await repos.events.get(eventId);
        seatedEvent(event);
        const quote = seatQuote(event, seatIds, calculatePrice);
        if (!await repos.events.touch(eventId, now)) fail('EVENT_INACTIVE', 'Etkinlik rezervasyona kapalı.', 409);
        let current = await repos.holds.current(actor.id, eventId);
        if (current && new Date(current.expiresAt) <= now) {
          await repos.allocations.releaseHold(current.id);
          await repos.holds.finish(current.id, 'expired');
          current = null;
        }
        if (current && sameSeats(current.seatIds, seatIds)) return publicHold(current);
        const expiresAt = current?.expiresAt ?? new Date(Math.min(now.getTime() + HOLD_DURATION_MS, new Date(event.startsAt).getTime()));
        const input = { seatIds: [...seatIds].sort(), ...quote, expiresAt };
        let saved;
        if (current) {
          await repos.allocations.releaseHold(current.id);
          saved = await repos.holds.update(current.id, { ...input, revision: (current.revision ?? 0) + 1 });
        } else saved = await repos.holds.create({ ...input, eventId, userId: actor.id, status: 'active' });
        await repos.allocations.claim(eventId, actor.id, saved.id, seatIds, expiresAt, now);
        return publicHold(saved);
      });
    },
    async release(actor, eventId) {
      requireUser(actor);
      return runInTransaction(async repos => {
        const event = await repos.events.get(eventId);
        if (!event) fail('NOT_FOUND', 'Etkinlik bulunamadı.', 404);
        // An event write orders release against confirmation and administrator changes.
        if (event.status === 'active' && new Date(event.startsAt) > clock()) await repos.events.touch(eventId, clock());
        const current = await repos.holds.current(actor.id, eventId);
        if (current) {
          await repos.allocations.releaseHold(current.id);
          await repos.holds.finish(current.id, new Date(current.expiresAt) <= clock() ? 'expired' : 'released');
        }
        return { released: true };
      });
    },
  };
}
