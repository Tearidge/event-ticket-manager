import { describe, expect, it } from 'vitest';
import { reservationCancelledNotification, eventCancelledNotification } from '../../src/services/notification-messages.js';

const reservation = Object.freeze({ id: 'r1', userId: 'u1', totalMinor: 12550 });
const event = Object.freeze({ id: 'e1', title: 'Konser' });
describe('Saf iptal bildirimi oluşturucuları', () => {
  it('rezervasyon iptalinde açık tür, doğru alıcı ve kaydedilmiş tutarı kullanır', () => {
    expect(reservationCancelledNotification(reservation, event)).toEqual({
      userId: 'u1', reservationId: 'r1', eventId: 'e1', type: 'reservation_cancelled',
      title: 'Rezervasyonunuz iptal edildi', message: 'Konser rezervasyonunuz iptal edildi. ₺125,50 tutarındaki ödemeniz iade edilecektir.',
      dedupKey: 'reservation-cancel:r1',
    });
  });
  it('etkinlik iptalinde gerekçeyi ve ayrı tür/tekrar önleme anahtarını üretir', () => {
    expect(eventCancelledNotification(reservation, event, 'Mekân kapandı')).toEqual({
      userId: 'u1', reservationId: 'r1', eventId: 'e1', type: 'event_cancelled',
      title: 'Etkinlik iptal edildi', message: 'Konser, Mekân kapandı nedeniyle iptal edildi. ₺125,50 tutarındaki ödemeniz iade edilecektir.',
      dedupKey: 'event-cancel:r1',
    });
  });
});
