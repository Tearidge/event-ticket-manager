import { assertActiveFuture, fail, requireUser } from './errors.js';

/** @param {{runInTransaction: import('../contracts/repositories.js').TransactionRunner,
 * reservations: import('../contracts/repositories.js').Reservations,
 * calculatePrice: import('../contracts/repositories.js').PriceCalculator, clock:()=>Date}} deps */
export function createReservationService({ runInTransaction, reservations, calculatePrice, clock }) {
  const sameRequest = (prior, input) => {
    if (prior.eventId !== input.eventId || prior.ticketTypeId !== input.ticketTypeId || prior.quantity !== input.quantity) {
      fail('IDEMPOTENCY_CONFLICT', 'Bu istek anahtarı farklı bir rezervasyon için kullanılmış.', 409);
    }
    return prior;
  };
  return {
    async create(actor, input, key) {
      requireUser(actor);
      if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(key)) {
        fail('INVALID_IDEMPOTENCY_KEY', 'Geçerli bir rezervasyon istek anahtarı gerekiyor.');
      }
      if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 5) {
        fail('INVALID_QUANTITY', 'Bir rezervasyonda 1–5 bilet seçebilirsiniz.');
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
          const ticket = event.ticketTypes.find(t => t.id === input.ticketTypeId);
          if (!ticket) fail('TICKET_NOT_FOUND', 'Bilet türü bulunamadı.', 404);
          const quote = calculatePrice({ unitPriceMinor: ticket.priceMinor, quantity: input.quantity, currency: 'TRY' });
          if (!await repos.events.allocate(event.id, ticket.id, input.quantity, now)) {
            fail('INSUFFICIENT_CAPACITY', 'Seçtiğiniz adet için yeterli kontenjan yok.', 409);
          }
          return repos.reservations.create({
            userId: actor.id, eventId: event.id, ticketTypeId: ticket.id,
            eventTitle: event.title, startsAt: event.startsAt, location: event.location,
            ticketName: ticket.name, quantity: input.quantity, unitPriceMinor: ticket.priceMinor,
            ...quote, status: 'confirmed', requestKey: key,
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
        await repos.events.release(event.id, reservation.ticketTypeId, reservation.quantity);
        await repos.notifications.add([{
          userId: actor.id, reservationId: id, eventId: event.id,
          title: 'Rezervasyonunuz iptal edildi',
          message: `${event.title} rezervasyonunuz iptal edildi. ${formatRefund(reservation.totalMinor)}`,
          dedupKey: `reservation-cancel:${id}`,
        }]);
        return repos.reservations.get(id);
      });
    },
    list(actor) { requireUser(actor); return reservations.listForUser(actor.id); },
  };
}

export function formatRefund(amount) {
  return `${new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(amount / 100)} tutarındaki ödemeniz iade edilecektir.`;
}
