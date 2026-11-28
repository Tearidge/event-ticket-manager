export class AppError extends Error {
  constructor(code, message, status = 400, fields) {
    super(message);
    this.name = 'AppError';
    Object.assign(this, { code, status, fields });
  }
}
export const fail = (code, message, status = 400) => { throw new AppError(code, message, status); };
export const requireUser = user => {
  if (!user) fail('UNAUTHENTICATED', 'Devam etmek için giriş yapın.', 401);
};
export const requireAdmin = user => {
  requireUser(user);
  if (user.role !== 'admin') fail('FORBIDDEN', 'Bu işlem için yönetici yetkisi gerekiyor.', 403);
};
export const assertActiveFuture = (event, now) => {
  if (!event) fail('NOT_FOUND', 'Etkinlik bulunamadı.', 404);
  if (event.status !== 'active') fail('EVENT_INACTIVE', 'Etkinlik artık rezervasyona açık değil.', 409);
  if (new Date(event.startsAt) <= now) fail('EVENT_STARTED', 'Etkinlik başladı; bu işlem yapılamaz.', 409);
};
