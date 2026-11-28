import { assertActiveFuture, fail, requireAdmin } from './errors.js';
import { formatRefund } from './reservations.js';

export function createEventService({ events, reservations, runInTransaction, clock }) {
  const validate = input => {
    if (new Date(input.startsAt) <= clock()) fail('INVALID_START', 'Etkinlik tarihi gelecekte olmalıdır.');
    if (new Set(input.ticketTypes.map(t => t.name.toLocaleLowerCase('tr-TR'))).size !== input.ticketTypes.length) {
      fail('DUPLICATE_TICKET_NAME', 'Bilet türlerinin adları farklı olmalıdır.');
    }
  };
  const finish = async (actor, id, reason, target) => {
    requireAdmin(actor);
    return runInTransaction(async repos => {
      const event = await repos.events.get(id);
      if (!event) fail('NOT_FOUND', 'Etkinlik bulunamadı.', 404);
      if (event.status === target || event.status === 'removed') {
        return { removed: event.status === 'removed', cancelled: true };
      }
      const history = await repos.reservations.hasForEvent(id);
      if (target === 'removed' && !history) {
        await repos.events.remove(id);
        return { removed: true };
      }
      if (target === 'cancelled') assertActiveFuture(event, clock());
      const active = await repos.reservations.listForEvent(id, 'confirmed');
      const reasonRequired = target === 'removed' ? history : active.length > 0;
      const normalizedReason = typeof reason === 'string' ? reason.trim() : '';
      if (reasonRequired && !normalizedReason) {
        fail('REASON_REQUIRED', 'Aktif rezervasyonlu iptal veya rezervasyon geçmişi bulunan silme için gerekçe yazın.');
      }
      if (normalizedReason.length > 500) fail('INVALID_REASON', 'Gerekçe en fazla 500 karakter olabilir.');
      const now = clock();
      await repos.events.finish(id, target, normalizedReason, now);
      await repos.reservations.cancelForEvent(id, normalizedReason, now);
      await repos.notifications.add(active.map(r => ({
        userId: r.userId, reservationId: r.id, eventId: id,
        title: 'Etkinlik iptal edildi',
        message: `${event.title}, ${normalizedReason} nedeniyle iptal edildi. ${formatRefund(r.totalMinor)}`,
        dedupKey: `event-cancel:${r.id}`,
      })));
      return { removed: target === 'removed', cancelled: true };
    });
  };
  return {
    list(query, actor, admin = false) {
      if (admin) requireAdmin(actor);
      return events.list(query, admin);
    },
    async detail(id, actor, admin = false) {
      if (admin) requireAdmin(actor);
      const event = await (admin ? events.get(id) : events.getPublic(id));
      if (!event) fail('NOT_FOUND', 'Etkinlik bulunamadı.', 404);
      return event;
    },
    async create(actor, input) { requireAdmin(actor); validate(input); return events.create(input); },
    async image(id, actor) {
      const image = await events.getImage(id, actor?.role === 'admin');
      if (!image) fail('NOT_FOUND', 'Etkinlik görseli bulunamadı.', 404);
      return image;
    },
    async update(actor, id, input) {
      requireAdmin(actor);
      validate(input);
      return runInTransaction(async repos => {
        const event = await repos.events.get(id);
        assertActiveFuture(event, clock());
        const hasHistory = await repos.reservations.hasForEvent(id);
        if (hasHistory) {
          if (new Date(event.startsAt).getTime() !== new Date(input.startsAt).getTime() ||
              event.ticketTypes.length !== input.ticketTypes.length) {
            fail('EVENT_LOCKED', 'Rezervasyon bulunan etkinliğin tarihi ve bilet türleri değiştirilemez.', 409);
          }
          for (const old of event.ticketTypes) {
            const next = input.ticketTypes.find(t => t.id === old.id);
            if (!next || old.name !== next.name || old.priceMinor !== next.priceMinor) {
              fail('EVENT_LOCKED', 'Rezervasyon bulunan etkinliğin bilet adı ve fiyatı değiştirilemez.', 409);
            }
            if (next.capacity < old.reserved) fail('CAPACITY_BELOW_RESERVED', 'Kapasite rezerve adetten düşük olamaz.', 409);
          }
        }
        return repos.events.update(id, input);
      });
    },
    cancel: (actor, id, reason) => finish(actor, id, reason, 'cancelled'),
    remove: (actor, id, reason) => finish(actor, id, reason, 'removed'),
    async reservationSummary(actor, id) {
      requireAdmin(actor);
      if (!await events.get(id)) fail('NOT_FOUND', 'Etkinlik bulunamadı.', 404);
      return reservations.listForEvent(id);
    },
  };
}
