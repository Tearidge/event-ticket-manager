import { assertActiveFuture, fail, requireUser } from './errors.js';
import { formatRefund } from './notification-messages.js';

/**
 * Business rules receive storage capabilities, clock and price function from composition.
 * @param {Pick<import('../contracts/repositories.js').UnitOfWork, 'reservations'|'events'> & {
 * runInTransaction:import('../contracts/repositories.js').TransactionRunner,
 * calculatePrice:import('../contracts/repositories.js').PriceCalculator,
 * clock:import('../contracts/repositories.js').Clock}} dependencies
 */
export function createReservationService({ runInTransaction, reservations, events, calculatePrice, clock }) {
  const sameRequest = (prior, input) => {
    const matches = prior.eventId === input.eventId && (input.holdId
      ? prior.holdId === input.holdId && prior.holdRevision === input.holdRevision
      : !prior.holdId && prior.ticketTypeId === input.ticketTypeId && prior.quantity === input.quantity);
    if (!matches) fail('IDEMPOTENCY_CONFLICT', 'Bu istek anahtarı farklı bir rezervasyon için kullanılmış.', 409);
    return prior;
  };
  return {
    async create(actor, input, key) {
      requireUser(actor);
      if (input.holdId && (!Number.isSafeInteger(input.holdRevision) || input.holdRevision < 0)) {
        fail('INVALID_HOLD_REVISION', 'Geçerli bir koltuk tutma sürümü gerekiyor. Seçiminizi yenileyin.');
      }
      if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(key)) {
        fail('INVALID_IDEMPOTENCY_KEY', 'Geçerli bir rezervasyon istek anahtarı gerekiyor.');
      }
      if (!input.holdId && (!Number.isSafeInteger(input.quantity) || input.quantity < 1)) {
        fail('INVALID_QUANTITY', 'Pozitif tam sayı bilet adedi girin.');
      }
      const existing = await reservations.findByKey(actor.id, key);
      if (existing) return sameRequest(existing, input);
      try {
        return await runInTransaction(async repos => {
          const prior = await repos.reservations.findByKey(actor.id, key);
          if (prior) return sameRequest(prior, input);
          const now = clock();
          const event = await repos.events.get(input.eventId);
          assertActiveFuture(event, now);
          const base = { userId: actor.id, eventId: event.id, eventTitle: event.title,
            startsAt: event.startsAt, location: event.location, status: 'confirmed', requestKey: key };
          if (event.bookingMode === 'assigned') {
            if (!input.holdId) fail('HOLD_REQUIRED', 'Önce seçtiğiniz koltukları geçici olarak tutun.', 409);
            if (!await repos.events.touch(event.id, now)) fail('EVENT_INACTIVE', 'Etkinlik rezervasyona kapalı.', 409);
            const hold = await repos.holds.get(input.holdId);
            if (!hold || hold.userId !== actor.id || hold.eventId !== event.id) fail('NOT_FOUND', 'Koltuk tutma kaydı bulunamadı.', 404);
            if (hold.status !== 'active' || new Date(hold.expiresAt) <= now) {
              fail('HOLD_EXPIRED', 'Koltuk tutma süresi doldu veya tutma kapandı. Yeniden seçim yapın.', 409);
            }
            if ((hold.revision ?? 0) !== input.holdRevision) {
              fail('HOLD_CHANGED', 'Koltuk seçimi başka bir sekmede değişti. Seçiminizi yeniden kontrol edin.', 409);
            }
            for (const line of hold.lineItems) {
              if (!await repos.events.allocate(event.id, line.ticketTypeId, line.quantity, now)) {
                fail('SEAT_UNAVAILABLE', 'Seçilen blokta yeterli kontenjan yok.', 409);
              }
            }
            const reservation = await repos.reservations.create({ ...base, bookingMode: 'assigned', holdId: hold.id, holdRevision: input.holdRevision,
              seats: hold.seats, lineItems: hold.lineItems, quantity: hold.seats.length,
              ticketName: hold.lineItems.map(line => line.name).join(', '),
              subtotalMinor: hold.subtotalMinor, discountMinor: hold.discountMinor,
              totalMinor: hold.totalMinor, currency: hold.currency,
            });
            await repos.allocations.confirm(hold.id, reservation.id, hold.seats.length, now);
            await repos.holds.finish(hold.id, 'confirmed', reservation.id);
            return reservation;
          }
          if (input.holdId) fail('INVALID_SELECTION', 'Bu etkinlikte koltuk seçimi bulunmuyor.');
          const ticket = event.ticketTypes.find(t => t.id === input.ticketTypeId);
          if (!ticket) fail('TICKET_NOT_FOUND', 'Bilet seçeneği bulunamadı.', 404);
          const lineItems = [{ ticketTypeId: ticket.id, name: ticket.name, description: ticket.description ?? '',
            unitPriceMinor: ticket.priceMinor, quantity: input.quantity, totalMinor: ticket.priceMinor * input.quantity }];
          const quote = calculatePrice({ lines: lineItems, currency: 'TRY' });
          if (!await repos.events.allocate(event.id, ticket.id, input.quantity, now)) {
            fail('INSUFFICIENT_CAPACITY', 'Seçtiğiniz adet için yeterli kontenjan yok.', 409);
          }
          return repos.reservations.create({ ...base, bookingMode: 'quantity', ticketTypeId: ticket.id,
            ticketName: ticket.name, quantity: input.quantity, unitPriceMinor: ticket.priceMinor,
            lineItems, ...quote,
          });
        });
      } catch (error) {
        if (error.code !== 'IDEMPOTENCY_RACE') throw error;
        const prior = await reservations.findByKey(actor.id, key);
        if (!prior) throw error;
        return sameRequest(prior, input);
      }
    },
    async cancel(actor, id) {
      requireUser(actor);
      return runInTransaction(async repos => {
        const reservation = await repos.reservations.get(id);
        if (!reservation || reservation.userId !== actor.id) fail('NOT_FOUND', 'Rezervasyon bulunamadı.', 404);
        if (reservation.status === 'cancelled') return reservation;
        const event = await repos.events.get(reservation.eventId);
        assertActiveFuture(event, clock());
        await repos.reservations.cancel(id, 'Kullanıcı tarafından iptal edildi.', clock());
        const lines = reservation.lineItems?.length ? reservation.lineItems : [{ ticketTypeId: reservation.ticketTypeId, quantity: reservation.quantity }];
        for (const line of lines) await repos.events.release(event.id, line.ticketTypeId, line.quantity);
        if (reservation.bookingMode === 'assigned') await repos.allocations.releaseReservation(id);
        await repos.notifications.add([{
          userId: actor.id, reservationId: id, eventId: event.id,
          title: 'Rezervasyonunuz iptal edildi',
          message: event.title + ' rezervasyonunuz iptal edildi. ' + formatRefund(reservation.totalMinor),
          dedupKey: 'reservation-cancel:' + id,
        }]);
        return repos.reservations.get(id);
      });
    },
    list(actor) { requireUser(actor); return reservations.listForUser(actor.id); },
    async image(actor, id) {
      requireUser(actor);
      const reservation = await reservations.get(id);
      if (!reservation || reservation.userId !== actor.id) fail('NOT_FOUND', 'Rezervasyon görseli bulunamadı.', 404);
      const image = await events.getImage(reservation.eventId, true);
      if (!image) fail('NOT_FOUND', 'Rezervasyon görseli bulunamadı.', 404);
      return image;
    },
  };
}
