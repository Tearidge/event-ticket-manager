import { assertActiveFuture, fail, requireAdmin } from './errors.js';
import { formatRefund } from './notification-messages.js';
import { blockCapacity } from '../../../shared/seating.js';

/**
 * @param {Pick<import('../contracts/repositories.js').UnitOfWork, 'events'|'reservations'|'templates'|'holds'> & {
 * runInTransaction:import('../contracts/repositories.js').TransactionRunner,
 * clock:import('../contracts/repositories.js').Clock}} dependencies
 */
export function createEventService({ events, reservations, templates, holds, runInTransaction, clock }) {
  const materialize = async (input, current) => {
    const { templateId, blockPrices, ...data } = input;
    if ((input.bookingMode ?? 'quantity') === 'quantity') {
      const ticketTypes = input.ticketTypes.map(ticket => {
        if (ticket.id === undefined) return ticket;
        if (typeof ticket.id !== 'string') fail('INVALID_TICKET_ID', 'Geçersiz bilet kimliği.');
        return { ...ticket, id: ticket.id.toLowerCase() };
      });
      const ids = ticketTypes.filter(ticket => ticket.id !== undefined).map(ticket => ticket.id);
      if (new Set(ids).size !== ids.length) fail('DUPLICATE_TICKET_ID', 'Bilet türlerinin kimlikleri benzersiz olmalıdır.');
      const existingIds = new Set(current?.ticketTypes.map(ticket => ticket.id) ?? []);
      if (ids.some(id => !existingIds.has(id))) {
        fail('INVALID_TICKET_ID', 'Bilet kimliği bu etkinliğe ait değil. Yeni bilet türlerini kimliksiz gönderin.');
      }
      return { ...data, ticketTypes, bookingMode: 'quantity', seatingPlan: null };
    }
    const existingPlan = current?.seatingPlan;
    const template = existingPlan?.templateId === templateId ? existingPlan : await templates.get(templateId);
    if (!template) fail('TEMPLATE_NOT_FOUND', 'Koltuk şablonu bulunamadı.', 404);
    if (!blockPrices || blockPrices.length !== template.blocks.length || new Set(blockPrices.map(p => p.blockId)).size !== blockPrices.length) {
      fail('INVALID_BLOCK_PRICES', 'Her blok için bir fiyat ve açıklama alanı bulunmalıdır.');
    }
    const ticketTypes = template.blocks.map(block => {
      const price = blockPrices.find(p => p.blockId === block.id);
      if (!price) fail('INVALID_BLOCK_PRICES', 'Blok fiyatı eksik.');
      const prior = current?.ticketTypes.find(t => t.blockId === block.id);
      return { ...(prior ? { id: prior.id } : {}), name: block.name, blockId: block.id,
        description: price.description ?? '', priceMinor: price.priceMinor, capacity: blockCapacity(block) };
    });
    const { id, createdAt, updatedAt, ...snapshot } = template;
    return { ...data, bookingMode: 'assigned', ticketTypes,
      seatingPlan: { ...snapshot, templateId, blocks: template.blocks } };
  };
  const validate = input => {
    if (new Date(input.startsAt) <= clock()) fail('INVALID_START', 'Etkinlik tarihi gelecekte olmalıdır.');
    if (new Set(input.ticketTypes.map(t => t.name.toLocaleLowerCase('tr-TR'))).size !== input.ticketTypes.length) {
      fail('DUPLICATE_TICKET_NAME', 'Bilet türlerinin adları farklı olmalıdır.');
    }
  };
  const finish = async (actor, id, reason, target) => {
    requireAdmin(actor);
    return runInTransaction(async repos => {
      const now = clock();
      const event = await repos.events.get(id);
      if (!event) fail('NOT_FOUND', 'Etkinlik bulunamadı.', 404);
      if (event.status === target || event.status === 'removed') {
        if (event.status === 'removed' && new Date(event.startsAt) <= now) return { removed: true, cancelled: false, archived: true };
        return { removed: event.status === 'removed', cancelled: true };
      }
      const history = await repos.reservations.hasForEvent(id);
      const archive = target === 'removed' && new Date(event.startsAt) <= now;
      if (target === 'removed' && !history && !archive) {
        await repos.holds?.cancelForEvent(id);
        await repos.allocations?.removeForEvent(id);
        await repos.events.remove(id);
        return { removed: true };
      }
      if (target === 'cancelled') assertActiveFuture(event, now);
      const active = archive ? [] : await repos.reservations.listForEvent(id, 'confirmed');
      const reasonRequired = target === 'removed' ? history : active.length > 0;
      const normalizedReason = typeof reason === 'string' ? reason.trim() : '';
      if (reasonRequired && !normalizedReason) {
        fail('REASON_REQUIRED', 'Aktif rezervasyonlu iptal veya rezervasyon geçmişi bulunan silme için gerekçe yazın.');
      }
      if (normalizedReason.length > 500) fail('INVALID_REASON', 'Gerekçe en fazla 500 karakter olabilir.');
      if (archive) await repos.events.archive(id, normalizedReason, now);
      else await repos.events.finish(id, target, normalizedReason, now);
      await repos.holds?.cancelForEvent(id);
      if (archive) {
        await repos.allocations?.releaseHeldForEvent(id);
        return { removed: true, cancelled: false, archived: true };
      }
      await repos.allocations?.removeForEvent(id);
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
      if (admin) {
        const [history, held] = await Promise.all([reservations.hasForEvent(id), holds?.hasActive(id, clock())]);
        return { ...event, editRestrictions: { locked: Boolean(history || held),
          reason: history ? 'reservation-history' : held ? 'active-hold' : null,
          editable: event.status === 'active' && new Date(event.startsAt) > clock() } };
      }
      return event;
    },
    async create(actor, input) {
      requireAdmin(actor);
      const data = await materialize(input);
      validate(data);
      return events.create(data);
    },
    async image(id, actor) {
      const image = await events.getImage(id, actor?.role === 'admin');
      if (!image) fail('NOT_FOUND', 'Etkinlik görseli bulunamadı.', 404);
      return image;
    },
    async update(actor, id, input) {
      requireAdmin(actor);
      return runInTransaction(async repos => {
        const event = await repos.events.get(id);
        assertActiveFuture(event, clock());
        const data = await materialize(input, event);
        validate(data);
        const hasHistory = await repos.reservations.hasForEvent(id);
        const hasHold = await repos.holds?.hasActive(id, clock());
        if (hasHistory || hasHold) {
          if (new Date(event.startsAt).getTime() !== new Date(data.startsAt).getTime() ||
              event.location !== data.location ||
              (event.bookingMode ?? 'quantity') !== data.bookingMode ||
              JSON.stringify(event.seatingPlan ?? null) !== JSON.stringify(data.seatingPlan ?? null) ||
              event.ticketTypes.length !== data.ticketTypes.length) {
            fail('EVENT_LOCKED', 'Rezervasyon veya aktif koltuk tutma varken tarih, mekân, model ve yerleşim değiştirilemez.', 409);
          }
          for (const old of event.ticketTypes) {
            const next = data.ticketTypes.find(t => t.id === old.id);
            if (!next || old.name !== next.name || old.priceMinor !== next.priceMinor) {
              fail('EVENT_LOCKED', 'Rezervasyon bulunan etkinliğin bilet adı ve fiyatı değiştirilemez.', 409);
            }
            if (next.capacity < old.reserved) fail('CAPACITY_BELOW_RESERVED', 'Kapasite rezerve adetten düşük olamaz.', 409);
          }
        }
        return repos.events.update(id, data);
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
