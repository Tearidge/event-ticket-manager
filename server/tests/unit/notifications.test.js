import { describe, expect, it, vi } from 'vitest';
import { createNotificationService } from '../../src/services/notifications.js';

describe('Bildirim sahipliği ve servis sözleşmesi', () => {
  it('oturumsuz listeleme ve okundu işlemi repository çağırmadan reddedilir', async () => {
    const notifications = { list: vi.fn(), markRead: vi.fn() };
    const service = createNotificationService({ notifications });
    expect(() => service.list(null)).toThrow(expect.objectContaining({ code: 'UNAUTHENTICATED' }));
    await expect(service.markRead(null, 'id')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(notifications.list).not.toHaveBeenCalled(); expect(notifications.markRead).not.toHaveBeenCalled();
  });
  it('listeleme yalnız oturum sahibi ve istenen sayfa için yapılır', async () => {
    const result = { items: [], unread: 0, page: 2, pages: 0 };
    const notifications = { list: vi.fn().mockResolvedValue(result) };
    expect(await createNotificationService({ notifications }).list({ id: 'mine' }, 2)).toBe(result);
    expect(notifications.list).toHaveBeenCalledWith('mine', 2);
  });
  it('başkasının veya olmayan bildirim aynı 404 davranışını verir', async () => {
    const notifications = { markRead: vi.fn().mockResolvedValue(null) };
    await expect(createNotificationService({ notifications }).markRead({ id: 'mine' }, 'other')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    expect(notifications.markRead).toHaveBeenCalledWith('other', 'mine');
  });
  it('okundu sonucu aynen döner', async () => {
    const result = { id: 'notice', readAt: new Date() };
    const notifications = { markRead: vi.fn().mockResolvedValue(result) };
    expect(await createNotificationService({ notifications }).markRead({ id: 'mine' }, 'notice')).toBe(result);
  });
  it('silme oturum ister ve yalnız sahibinin kaydını siler', async () => {
    const notifications = { remove: vi.fn().mockResolvedValue(true) };
    const service = createNotificationService({ notifications });
    await expect(service.remove(null, 'notice')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(notifications.remove).not.toHaveBeenCalled();
    await expect(service.remove({ id: 'mine' }, 'notice')).resolves.toBeUndefined();
    expect(notifications.remove).toHaveBeenCalledWith('notice', 'mine');
  });
  it('başkasının veya silinmiş bildirimi silmek 404 döndürür', async () => {
    const service = createNotificationService({ notifications: { remove: vi.fn().mockResolvedValue(false) } });
    await expect(service.remove({ id: 'mine' }, 'missing')).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });
});
