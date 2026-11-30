import { fail, requireUser } from './errors.js';

/** @param {{notifications:import('../contracts/repositories.js').Notifications}} dependencies */
export function createNotificationService({ notifications }) {
  return {
    list(actor, page = 1) {
      requireUser(actor);
      return notifications.list(actor.id, page);
    },
    async markRead(actor, id) {
      requireUser(actor);
      const notification = await notifications.markRead(id, actor.id);
      if (!notification) fail('NOT_FOUND', 'Bildirim bulunamadı.', 404);
      return notification;
    },
    async remove(actor, id) {
      requireUser(actor);
      if (!await notifications.remove(id, actor.id)) fail('NOT_FOUND', 'Bildirim bulunamadı.', 404);
    },
  };
}
