/**
 * Shared cancellation wording; this formats text and performs no refund operation.
 * @param {number} amount - Saved reservation total in integer TRY minor units.
 * @returns {string}
 */
export function formatRefund(amount) {
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(amount / 100) + ' tutarındaki ödemeniz iade edilecektir.';
}

/**
 * @param {Pick<import('../contracts/repositories.js').Reservation,'id'|'userId'|'totalMinor'>} reservation
 * @param {Pick<import('../contracts/repositories.js').EventRecord,'id'|'title'>} event
 * @returns {import('../contracts/repositories.js').NotificationWrite}
 */
export function reservationCancelledNotification(reservation, event) {
  return { userId: reservation.userId, reservationId: reservation.id, eventId: event.id,
    type: 'reservation_cancelled', title: 'Rezervasyonunuz iptal edildi',
    message: event.title + ' rezervasyonunuz iptal edildi. ' + formatRefund(reservation.totalMinor),
    dedupKey: 'reservation-cancel:' + reservation.id };
}

/**
 * @param {Pick<import('../contracts/repositories.js').Reservation,'id'|'userId'|'totalMinor'>} reservation
 * @param {Pick<import('../contracts/repositories.js').EventRecord,'id'|'title'>} event
 * @param {string} reason
 * @returns {import('../contracts/repositories.js').NotificationWrite}
 */
export function eventCancelledNotification(reservation, event, reason) {
  return { userId: reservation.userId, reservationId: reservation.id, eventId: event.id,
    type: 'event_cancelled', title: 'Etkinlik iptal edildi',
    message: `${event.title}, ${reason} nedeniyle iptal edildi. ${formatRefund(reservation.totalMinor)}`,
    dedupKey: `event-cancel:${reservation.id}` };
}
