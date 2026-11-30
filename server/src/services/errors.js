export class AppError extends Error {
  /** @param {string} code @param {string} message @param {Record<string, string>} [fields] */
  constructor(code, message, fields) {
    super(message);
    this.name = 'AppError';
    Object.assign(this, { code, fields });
  }
}
export const fail = (code, message, fields) => { throw new AppError(code, message, fields); };
export const requireUser = user => {
  if (!user) fail('UNAUTHENTICATED', 'Devam etmek için giriş yapın.');
};
export const requireAdmin = user => {
  requireUser(user);
  if (user.role !== 'admin') fail('FORBIDDEN', 'Bu işlem için yönetici yetkisi gerekiyor.');
};
export const assertActiveFuture = (event, now) => {
  if (!event) fail('NOT_FOUND', 'Etkinlik bulunamadı.');
  if (event.status !== 'active') fail('EVENT_INACTIVE', 'Etkinlik artık rezervasyona açık değil.');
  if (new Date(event.startsAt) <= now) fail('EVENT_STARTED', 'Etkinlik başladı; bu işlem yapılamaz.');
};
