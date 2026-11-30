import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createSystem } from '../server/src/composition/create-system.js';
import { passwords } from '../server/src/infrastructure/auth/passwords.js';
import { localDateTime } from '../client/src/lib/format.js';
import { seedTemplates } from '../server/src/infrastructure/mongo/template-fixtures.js';
import { seedAssignedDemo } from '../server/src/infrastructure/mongo/demo-event.js';
if (existsSync('.env')) process.loadEnvFile('.env');
let system, event, user;
const password = 'e2e-fixture-password-only';
const email = role => `e2e-${role}@example.test`;
const input = { title: 'Mimari buluşması', description: 'Yazılım mimarisi ve tasarım kararları üzerine birlikte konuşacağımız bir buluşma.', category: 'Teknoloji', location: 'İstanbul · Test Salonu', ticketTypes: [{ name: 'Genel giriş', priceMinor: 12550, capacity: 10 }] };
test.beforeAll(async () => {
  const url = new URL(process.env.TEST_MONGODB_URI);
  if (!/^event_ticket_manager_test(?:_|$)/.test(url.pathname.slice(1))) throw new Error('Güvenli test DB adı gerekiyor.');
  url.pathname = '/event_ticket_manager_test_e2e';
  system = await createSystem(url.toString());
});
test.beforeEach(async () => {
  for (const model of Object.values(system.models)) await model.deleteMany({});
  await seedTemplates(system.repositories.templates);
  const passwordHash = await passwords.hash(password);
  for (const role of ['admin', 'user']) {
    const saved = await system.repositories.users.create({ name: role === 'admin' ? 'Test Yönetici' : 'Test Kullanıcı', email: email(role), passwordHash, role });
    if (role === 'user') user = saved;
  }
  event = await system.repositories.events.create({ ...input, startsAt: new Date(Date.now() + 7 * 86400000) });
});
test.afterAll(async () => { await system?.close(); });
async function login(page, role = 'user') {
  await page.goto('/giris');
  await page.getByLabel('E-posta', { exact: true }).fill(email(role));
  await page.getByLabel('Parola', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Çıkış', exact: true })).toBeVisible();
}
test('arama, sol/mobil filtre ve boş durum', async ({ page }, testInfo) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mimari buluşması' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Keşfet', exact: true })).toHaveCount(0);
  if (testInfo.project.name === 'mobile') await page.getByRole('button', { name: 'Filtreler', exact: true }).click();
  await page.getByLabel('Müzik', { exact: true }).click();
  await expect(page.getByLabel('Müzik', { exact: true })).toBeChecked();
  await expect(page.getByRole('heading', { name: 'Biraz daha geniş bakalım' })).toBeVisible();
  await page.getByRole('button', { name: 'Temizle', exact: true }).click();
  await page.getByLabel('Etkinlik veya mekân ara').fill('Mimari');
  await page.getByRole('button', { name: 'Ara', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mimari buluşması' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `test-results/home-${testInfo.project.name}.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('geçersiz tarih URL filtreleri ekranı çökertmeden temizlenir', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  for (const query of ['toDate=abc', 'fromDate=2027-02-30&toDate=abc', 'fromDate=2028-03-01&toDate=2028-02-29']) {
    await page.goto('/?' + query);
    await expect(page.getByRole('heading', { name: 'Unutulmaz Anlar, Bir Tık Uzağında' })).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.has('toDate')).toBe(false);
    await expect(page.getByRole('heading', { name: 'Sayfa görüntülenemedi' })).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('panelden ve sayfadan bildirim silinir; sayaç ve son sayfa güncellenir', async ({ page }, testInfo) => {
  await system.models.Notification.insertMany(Array.from({ length: 22 }, (_, i) => ({
    userId: user.id, title: i === 21 ? 'Etkinlik iptal edildi' : `Bildirim ${i}`,
    message: `Bildirim silme testi ${i}.`, type: i === 21 ? 'event_cancelled' : 'general', dedupKey: `delete-test-${i}`,
    createdAt: new Date(Date.now() + i * 1000),
  })));
  await login(page);
  const trigger = page.getByRole('button', { name: 'Bildirimler', exact: true });
  await expect(trigger).toHaveAccessibleDescription('22 okunmamış bildirim');
  await expect(trigger).toHaveClass(/has-cancellation/);
  await trigger.click();
  const preview = page.getByRole('dialog', { name: 'Bildirim önizlemesi' });
  await page.screenshot({ path: `test-results/notification-delete-${testInfo.project.name}.png` });
  await preview.getByRole('button', { name: 'Etkinlik iptal edildi bildirimini sil', exact: true }).click();
  await expect(preview.getByRole('heading', { name: 'Etkinlik iptal edildi', exact: true })).toHaveCount(0);
  await expect(trigger).toHaveAccessibleDescription('21 okunmamış bildirim');
  await expect(trigger).not.toHaveClass(/has-cancellation/);
  await page.getByRole('link', { name: 'Tüm bildirimler', exact: true }).click();
  await page.getByRole('button', { name: 'Sonraki', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bildirim 0', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Okundu işaretle', exact: true }).click();
  await expect(page.getByText('OKUNDU', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Bildirim 0 bildirimini sil', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bildirim 20', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sonraki', exact: true })).toHaveCount(0);
  await expect(page.locator('.notification-list article')).toHaveCount(20);
  await expect(trigger).toHaveAccessibleDescription('20 okunmamış bildirim');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bildirim 20', exact: true })).toBeVisible();
  expect(await system.models.Notification.countDocuments()).toBe(20);
  expect(await system.models.Notification.countDocuments({ title: 'Bildirim 0' })).toBe(0);
});

test('rezervasyonlu admin formunda alanlar kilitli; açıklama değişikliği kilitli değerleri korur', async ({ page }, testInfo) => {
  await system.reservations.create(user, { eventId: event.id, ticketTypeId: event.ticketTypes[0].id, quantity: 1 }, randomUUID());
  await login(page, 'admin');
  await page.goto(`/yonetim/etkinlikler/${event.id}/duzenle`);
  await expect(page.getByRole('status')).toContainText('Rezervasyon geçmişi');
  for (const label of ['Tarih ve saat', 'Mekân', 'Katılım biçimi', 'Bilet adı', 'Fiyat (TL)']) await expect(page.getByLabel(label, { exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Bilet seçeneği ekle', exact: true })).toBeDisabled();
  await page.screenshot({ path: `test-results/locked-admin-${testInfo.project.name}.png`, fullPage: true });
  await page.locator('textarea[name="description"]').fill('Rezervasyonlu etkinlik için düzenlenen yeni açıklama metni.');
  await page.getByRole('button', { name: 'Değişiklikleri kaydet', exact: true }).click();
  await expect(page).toHaveURL('/yonetim');
  const current = await system.repositories.events.get(event.id);
  expect(current.location).toBe(event.location);
  expect(new Date(current.startsAt)).toEqual(new Date(event.startsAt));
  expect(current.description).toContain('düzenlenen yeni açıklama');
});

test('aktif tutmalı koltuklu admin formunda şablon ve blok fiyatı kilitli, bilet açıklaması düzenlenebilir', async ({ page }) => {
  const administrator = await system.repositories.users.findByEmail(email('admin'));
  const demo = await seedAssignedDemo(system, administrator);
  await system.seating.hold(user, demo.id, ['A-R1-S1']);
  await login(page, 'admin');
  await page.goto(`/yonetim/etkinlikler/${demo.id}/duzenle`);
  await expect(page.getByRole('status')).toContainText('Aktif koltuk tutma');
  await expect(page.getByLabel('Şablon', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('A Blok fiyatı (TL)', { exact: true })).toBeDisabled();
  await page.getByLabel('A Blok bilet açıklaması', { exact: true }).fill('Ön blok için güncellenmiş açıklama.');
  await page.getByRole('button', { name: 'Değişiklikleri kaydet', exact: true }).click();
  await expect(page).toHaveURL('/yonetim');
  const current = await system.repositories.events.get(demo.id);
  expect(current.ticketTypes[0].priceMinor).toBe(100000);
  expect(current.ticketTypes[0].description).toBe('Ön blok için güncellenmiş açıklama.');
});

test('geçmiş etkinlik arşivlenirken rezervasyon ve bildirim geçmişi değişmez', async ({ page }) => {
  const reservation = await system.reservations.create(user, { eventId: event.id, ticketTypeId: event.ticketTypes[0].id, quantity: 1 }, randomUUID());
  await system.models.Event.updateOne({ _id: event.id }, { $set: { startsAt: new Date(Date.now() - 1000) } });
  await login(page, 'admin'); await page.goto('/yonetim');
  await page.getByRole('button', { name: 'Arşivle', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/İptal veya iade bildirimi oluşturulmaz/)).toBeVisible();
  await dialog.getByLabel('Gerekçe', { exact: false }).fill('Program arşivi');
  await dialog.getByRole('button', { name: 'Arşivle', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Etkinlik arşivlendi' })).toBeVisible();
  expect((await system.repositories.reservations.get(reservation.id)).status).toBe('confirmed');
  expect((await system.repositories.events.get(event.id)).ticketTypes[0].reserved).toBe(1);
  expect(await system.models.Notification.countDocuments()).toBe(0);
});
test('referans arama alanında popüler etiketler yoktur; arama ve geri gezinme çalışır', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Unutulmaz Anlar, Bir Tık Uzağında' })).toBeVisible();
  expect((await page.request.get('/images/search-hero.png')).status()).toBe(200);
  await expect(page.getByRole('navigation', { name: 'Popüler aramalar' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Konserler', exact: true })).toHaveCount(0);
  const search = page.getByLabel('Etkinlik veya mekân ara', { exact: true });
  await search.fill('Mimari');
  await page.getByRole('button', { name: 'Ara', exact: true }).click();
  await expect(page).toHaveURL(/search=Mimari/);
  await search.fill('Festival');
  await page.getByRole('button', { name: 'Ara', exact: true }).click();
  await expect(page).toHaveURL(/search=Festival/);
  await page.goBack();
  await expect(search).toHaveValue('Mimari');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('hesap adı ve e-posta güncellenir; yeni e-posta ile tekrar girilir', async ({ page }, testInfo) => {
  await login(page);
  await page.getByRole('link', { name: 'Hesabım', exact: true }).click();
  const profile = page.getByRole('region', { name: 'Profil bilgileri' });
  await profile.getByLabel('Ad soyad', { exact: true }).fill('Güncel Kullanıcı');
  await profile.getByRole('button', { name: 'Bilgileri kaydet' }).click();
  await expect(profile.getByRole('status')).toContainText('Profil bilgilerin güncellendi');
  await page.reload();
  await expect(profile.getByLabel('Ad soyad', { exact: true })).toHaveValue('Güncel Kullanıcı');
  await page.screenshot({ path: `test-results/account-${testInfo.project.name}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await profile.getByLabel('E-posta', { exact: true }).fill('updated-user@example.test');
  await profile.getByLabel('E-posta değişikliği için mevcut şifre', { exact: true }).fill('incorrect-password');
  await profile.getByRole('button', { name: 'Bilgileri kaydet' }).click();
  await expect(profile.getByRole('alert')).toContainText('Mevcut şifre hatalı');
  await profile.getByLabel('E-posta değişikliği için mevcut şifre', { exact: true }).fill(password);
  await profile.getByRole('button', { name: 'Bilgileri kaydet' }).click();
  await expect(profile.getByRole('status')).toContainText('E-posta güncellendi');
  await page.reload();
  await expect(profile.getByLabel('E-posta', { exact: true })).toHaveValue('updated-user@example.test');
  await page.getByRole('button', { name: 'Çıkış', exact: true }).click();
  await expect(page).toHaveURL(/\/(?:giris)?$/);
  await page.goto('/giris');
  await page.getByLabel('E-posta', { exact: true }).fill(email('user'));
  await page.getByLabel('Parola', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('E-posta veya parola hatalı');
  await page.getByLabel('E-posta', { exact: true }).fill('updated-user@example.test');
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Hesabım', exact: true })).toBeVisible();
});

test('şifre tekrarını ve mevcut şifreyi doğrular; yeni şifreyle giriş yapılır', async ({ page }) => {
  await login(page);
  await page.goto('/hesabim');
  const form = page.getByRole('region', { name: 'Şifre değiştir', exact: true });
  const nextPassword = 'updated-e2e-password-only';
  await form.getByLabel('Mevcut şifre', { exact: true }).fill(password);
  await form.getByLabel('Yeni şifre', { exact: true }).fill(nextPassword);
  await form.getByLabel('Yeni şifre tekrarı', { exact: true }).fill('different-password');
  await form.getByRole('button', { name: 'Şifreyi değiştir', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('eşleşmiyor');
  await form.getByLabel('Yeni şifre tekrarı', { exact: true }).fill(nextPassword);
  await form.getByLabel('Mevcut şifre', { exact: true }).fill('incorrect-password');
  await form.getByRole('button', { name: 'Şifreyi değiştir', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('Mevcut şifre hatalı');
  await form.getByLabel('Mevcut şifre', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Şifreyi değiştir', exact: true }).click();
  await expect(form.getByRole('status')).toContainText('Şifren güncellendi');
  await expect(form.getByLabel('Yeni şifre', { exact: true })).toHaveValue('');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hesabım', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Çıkış', exact: true }).click();
  await expect(page).toHaveURL(/\/(?:giris)?$/);
  await page.goto('/giris');
  await page.getByLabel('E-posta', { exact: true }).fill(email('user'));
  await page.getByLabel('Parola', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('E-posta veya parola hatalı');
  await page.getByLabel('Parola', { exact: true }).fill(nextPassword);
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Hesabım', exact: true })).toBeVisible();
});
test('giriş, görselli rezervasyon, iptal ve kalıcı bildirim', async ({ page }, testInfo) => {
  await system.models.Event.updateOne({ _id: event.id }, { $set: { image: { contentType: 'image/png', data: readFileSync('docs/screenshots/home-desktop.png') } } });
  await login(page);
  await page.getByRole('heading', { name: 'Mimari buluşması' }).click();
  await page.getByLabel('Bilet adedi', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Rezervasyon yap', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Rezervasyonun oluşturuldu' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mimari buluşması' })).toBeVisible();
  const cover = page.getByAltText('Mimari buluşması etkinlik görseli', { exact: true });
  await expect(cover).toBeVisible();
  await expect.poll(() => cover.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Rezervasyonu iptal et', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Rezervasyonu iptal et', exact: true }).click();
  await expect(page.getByText('İptal edildi', { exact: true })).toBeVisible();
  await expect(cover).toBeVisible();
  await expect.poll(() => cover.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: `test-results/reservations-${testInfo.project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Bildirimler', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Bildirim önizlemesi' })).toBeVisible();
  await page.getByRole('link', { name: 'Tüm bildirimler', exact: true }).click();
  await expect(page.getByText(/tutarındaki ödemeniz iade edilecektir/)).toBeVisible();
  await page.getByRole('button', { name: 'Okundu işaretle' }).click();
  await expect(page.getByText('OKUNDU', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('OKUNDU', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('admin oluşturma, düzenleme ve rezervasyonsuz silme', async ({ page }) => {
  await login(page, 'admin');
  await page.getByRole('link', { name: 'Yönetim', exact: true }).click();
  await page.getByRole('link', { name: 'Etkinlik oluştur', exact: true }).click();
  await page.getByLabel('Başlık', { exact: true }).fill('Yeni sanat buluşması');
  await page.getByLabel('Kategori', { exact: true }).selectOption('Sanat');
  await page.getByLabel('Tarih ve saat').fill(localDateTime(new Date(Date.now() + 14 * 86400000)));
  await page.getByLabel('Mekân', { exact: true }).fill('Kadıköy · Test Galeri');
  await page.getByLabel('Açıklama', { exact: true }).fill('Sanat üzerine konuşmalar ve yeni üretimler için düzenlenen test etkinliği.');
  await page.getByLabel('Fiyat (TL)', { exact: true }).fill('350,50');
  await page.getByLabel('Görsel seç', { exact: true }).setInputFiles({ name: 'test.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
  await expect(page.getByRole('alert')).toContainText('JPEG, PNG veya WebP');
  await page.getByLabel('Görsel seç', { exact: true }).setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: readFileSync('docs/screenshots/home-desktop.png') });
  await expect(page.getByAltText('Seçilen etkinlik görselinin önizlemesi')).toBeVisible();
  await page.getByRole('button', { name: 'Etkinliği oluştur', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Yeni sanat buluşması', exact: true })).toBeVisible();
  const created = await system.models.Event.findOne({ title: 'Yeni sanat buluşması' });
  await page.goto(`/etkinlikler/${created.id}`);
  const photo = page.getByAltText('Yeni sanat buluşması etkinlik görseli', { exact: true });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await page.goto('/');
  await expect(page.getByAltText('Yeni sanat buluşması etkinlik görseli', { exact: true })).toBeVisible();
  await page.goto('/yonetim');
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Yeni sanat buluşması', exact: true }) });
  await card.getByRole('link', { name: 'Düzenle', exact: true }).click();
  await expect(page.getByAltText('Seçilen etkinlik görselinin önizlemesi')).toBeVisible();
  await page.getByRole('button', { name: 'Görseli kaldır', exact: true }).click();
  await page.getByLabel('Başlık', { exact: true }).fill('Düzenlenen sanat buluşması');
  await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
  const updated = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Düzenlenen sanat buluşması' }) });
  await expect(updated).toBeVisible();
  expect((await system.repositories.events.get(created.id)).imageInfo).toBeNull();
  await updated.getByRole('button', { name: 'Sil', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Etkinliği sil', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Düzenlenen sanat buluşması' })).toHaveCount(0);
});
test('admin gerekçeli kaldırma kullanıcıya iade bildirir', async ({ page }) => {
  await system.reservations.create(user, { eventId: event.id, ticketTypeId: event.ticketTypes[0].id, quantity: 1 }, randomUUID());
  await login(page, 'admin'); await page.goto('/yonetim');
  await page.getByRole('button', { name: 'Sil', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Gerekçe', { exact: false }).fill('Mekân kapandı');
  await page.getByRole('dialog').getByRole('button', { name: 'Etkinliği sil', exact: true }).click();
  await expect(page.getByText('Yayından kaldırıldı', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Çıkış', exact: true }).click();
  await login(page);
  const notifications = page.getByRole('button', { name: 'Bildirimler', exact: true });
  await expect(notifications).toHaveClass(/has-cancellation/);
  await notifications.click();
  const preview = page.getByRole('dialog', { name: 'Bildirim önizlemesi' });
  await expect(preview.getByText(/Mekân kapandı nedeniyle iptal edildi/)).toBeVisible();
  await expect(preview.getByRole('heading', { name: 'Etkinlik iptal edildi' }).locator('..')).toHaveClass(/event-cancelled/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  await expect(notifications).toBeFocused();
  await notifications.click();
  await page.getByRole('link', { name: 'Tüm bildirimler', exact: true }).click();
  await expect(page.getByText(/Mekân kapandı nedeniyle iptal edildi/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/tutarındaki ödemeniz iade edilecektir/)).toBeVisible();
});
test('aktif rezervasyonsuz iptal gerekçe istemez; arada rezervasyon gelirse gerekçe alanı açılır', async ({ page }) => {
  await login(page, 'admin'); await page.goto('/yonetim');
  await page.getByRole('button', { name: 'İptal et', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Gerekçe', { exact: false })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Etkinliği iptal et', exact: true }).click();
  await expect(page.getByText('İptal edildi', { exact: true })).toBeVisible();

  const past = await system.repositories.events.create({ ...input, title: 'Geçmişi bulunan etkinlik', startsAt: new Date(Date.now() + 7 * 86400000) });
  const reservation = await system.reservations.create(user, { eventId: past.id, ticketTypeId: past.ticketTypes[0].id, quantity: 1 }, randomUUID());
  await system.reservations.cancel(user, reservation.id);
  await page.reload();
  const pastCard = page.getByRole('article').filter({ has: page.getByRole('heading', { name: past.title, exact: true }) });
  await pastCard.getByRole('button', { name: 'İptal et', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Gerekçe', { exact: false })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Etkinliği iptal et', exact: true }).click();
  await expect(pastCard.getByText('İptal edildi', { exact: true })).toBeVisible();

  const race = await system.repositories.events.create({ ...input, title: 'Eşzamanlı rezervasyon', startsAt: new Date(Date.now() + 7 * 86400000) });
  await page.reload();
  const raceCard = page.getByRole('article').filter({ has: page.getByRole('heading', { name: race.title, exact: true }) });
  await raceCard.getByRole('button', { name: 'İptal et', exact: true }).click();
  await system.reservations.create(user, { eventId: race.id, ticketTypeId: race.ticketTypes[0].id, quantity: 1 }, randomUUID());
  await page.getByRole('dialog').getByRole('button', { name: 'Etkinliği iptal et', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('gerekçe yazın');
  await page.getByRole('dialog').getByLabel('Gerekçe', { exact: true }).fill('Program değişikliği');
  await page.getByRole('dialog').getByRole('button', { name: 'Etkinliği iptal et', exact: true }).click();
  await expect(raceCard.getByText('İptal edildi', { exact: true })).toBeVisible();
});
test('spor şablonu, blok fiyatları, 5 dakika tutma, yenileme ve farklı bloklardan rezervasyon', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/yonetim/etkinlikler/yeni');
  await page.getByLabel('Başlık', { exact: true }).fill('Bloklu spor buluşması');
  await page.getByLabel('Kategori', { exact: true }).selectOption('Spor');
  await page.getByLabel('Tarih ve saat', { exact: true }).fill(localDateTime(new Date(Date.now() + 14 * 86400000)));
  await page.getByLabel('Mekân', { exact: true }).fill('Demo Spor Alanı');
  await page.getByLabel('Açıklama', { exact: true }).fill('Koltuk seçimi ve blok fiyatlandırmasıyla örnek bir spor etkinliği.');
  await page.getByLabel('Katılım biçimi', { exact: true }).selectOption('assigned');
  await page.getByLabel('Şablon', { exact: true }).selectOption({ label: 'Tribünlü spor alanı' });
  await expect(page.getByText('10 blok · 500 koltuk.', { exact: false })).toBeVisible();
  for (const block of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) {
    await page.getByLabel(`${block} Blok fiyatı (TL)`, { exact: true }).fill(block === 'J' ? '500' : '1000');
  }
  await page.getByLabel('A Blok bilet açıklaması', { exact: true }).fill('Ön tribün açıklaması');
  await page.getByLabel('J Blok bilet açıklaması', { exact: true }).fill('Arka tribün açıklaması');
  await page.getByRole('button', { name: 'Etkinliği oluştur', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Bloklu spor buluşması', exact: true })).toBeVisible();
  const assigned = await system.models.Event.findOne({ title: 'Bloklu spor buluşması' });
  await page.getByRole('button', { name: 'Çıkış', exact: true }).click();
  await login(page); await page.goto(`/etkinlikler/${assigned.id}`);
  await expect(page.getByRole('heading', { name: 'Bloklar ve koltuklar' })).toBeVisible();
  for (let number = 1; number <= 6; number++) {
    await page.getByRole('button', { name: `A Blok, sıra 1, koltuk ${number}, müsait`, exact: true }).click();
  }
  await page.getByLabel('Blok seç', { exact: true }).selectOption('J');
  await page.getByRole('button', { name: 'J Blok, sıra 1, koltuk 1, müsait', exact: true }).click();
  await expect(page.locator('.booking-total strong')).toContainText('6.500,00');
  await page.getByRole('button', { name: 'Koltukları 5 dakika tut', exact: true }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  const before = await system.repositories.holds.current(user.id, assigned.id);
  await page.reload();
  await expect(page.getByRole('timer')).toBeVisible();
  expect((await system.repositories.holds.current(user.id, assigned.id)).expiresAt).toEqual(before.expiresAt);
  await page.screenshot({ path: `test-results/seating-${testInfo.project.name}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Rezervasyonu tamamla', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Rezervasyonun oluşturuldu' })).toBeVisible();
  await expect(page.locator('.reserved-seat-list li')).toHaveCount(7);
  await expect(page.getByText('Ön tribün açıklaması', { exact: true })).toBeVisible();
  await expect(page.getByText('Arka tribün açıklaması', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Rezervasyonu iptal et', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Rezervasyonu iptal et', exact: true }).click();
  await expect(page.getByText('İptal edildi', { exact: true })).toBeVisible();
  expect(await system.models.SeatAllocation.countDocuments({ eventId: assigned.id })).toBe(0);
});
test('başka sekmede değişen tutma eski ekrandan kesinleşmez; yeniden seçim gerekir', async ({ page }) => {
  const administrator = await system.repositories.users.findByEmail(email('admin'));
  const demo = await seedAssignedDemo(system, administrator);
  await login(page);
  await page.goto(`/etkinlikler/${demo.id}`);
  await page.getByRole('button', { name: 'A Blok, sıra 1, koltuk 1, müsait', exact: true }).click();
  await page.getByRole('button', { name: 'Koltukları 5 dakika tut', exact: true }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  const first = await system.repositories.holds.current(user.id, demo.id);
  await page.route('**/api/reservations', async route => {
    expect(route.request().postDataJSON().holdRevision).toBe(first.revision);
    await system.seating.hold(user, demo.id, ['A-R1-S2']);
    await route.continue();
  }, { times: 1 });
  await page.getByRole('button', { name: 'Rezervasyonu tamamla', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Koltuk seçimi başka bir sekmede değişti');
  expect(await system.models.Reservation.countDocuments()).toBe(0);
  await expect(page.getByRole('button', { name: 'Rezervasyonu tamamla', exact: true })).toHaveCount(0);
  await expect(page.locator('.selected-seat-list li')).toHaveCount(0);
  await page.getByRole('button', { name: 'A Blok, sıra 1, koltuk 2, sende tutuluyor', exact: true }).click();
  await page.getByRole('button', { name: 'Rezervasyonu tamamla', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Rezervasyonun oluşturuldu' })).toBeVisible();
  await expect(page.locator('.reserved-seat-list li')).toHaveText(['A Blok · Sıra 1 · Koltuk 2']);
});

test('sunucu saatiyle tutma süresi hesaplanır; geciken eski müsaitlik yanıtı elenir', async ({ page }) => {
  const administrator = await system.repositories.users.findByEmail(email('admin'));
  const demo = await seedAssignedDemo(system, administrator);
  await page.addInitScript(() => {
    const originalNow = Date.now;
    Date.now = () => originalNow() + 3600000;
  });
  await login(page);
  await page.goto(`/etkinlikler/${demo.id}`);
  await page.getByRole('button', { name: 'A Blok, sıra 1, koltuk 1, müsait', exact: true }).click();
  await page.getByRole('button', { name: 'Koltukları 5 dakika tut', exact: true }).click();
  await expect(page.getByRole('timer')).toContainText(/(?:4:\d{2}|5:00)/);
  const latest = await (await page.request.get(`/api/events/${demo.id}/seats`)).json();
  const stale = { ...latest, seats: [...latest.seats.filter(s => s.id !== 'A-R1-S2'), { id: 'A-R1-S2', status: 'held' }] };
  let releaseFirst, firstStarted;
  const delayed = new Promise(resolve => { releaseFirst = resolve; });
  const started = new Promise(resolve => { firstStarted = resolve; });
  let count = 0;
  await page.route(`**/api/events/${demo.id}/seats`, async route => {
    if (++count === 1) {
      firstStarted(); await delayed;
      await route.fulfill({ json: stale });
    } else await route.fulfill({ json: latest });
  });
  const refresh = page.getByRole('button', { name: 'Müsaitliği yenile', exact: true });
  await refresh.click(); await started;
  const second = page.waitForResponse(response => response.url().endsWith(`/events/${demo.id}/seats`));
  await refresh.click(); await second;
  const first = page.waitForResponse(response => response.url().endsWith(`/events/${demo.id}/seats`));
  releaseFirst(); await first;
  // Wait until both JSON bodies and React updates have had a turn before checking the stale state.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.getByRole('button', { name: 'A Blok, sıra 1, koltuk 2, müsait', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Rezervasyonu tamamla', exact: true })).toBeEnabled();
});

test('kesinleştirme cevabı ağda kaybolunca aynı idempotency anahtarıyla tek rezervasyon oluşur', async ({ page }) => {
  const administrator = await system.repositories.users.findByEmail(email('admin'));
  const demo = await seedAssignedDemo(system, administrator);
  await login(page); await page.goto(`/etkinlikler/${demo.id}`);
  await page.getByRole('button', { name: 'A Blok, sıra 1, koltuk 1, müsait', exact: true }).click();
  await page.getByRole('button', { name: 'Koltukları 5 dakika tut', exact: true }).click();
  const confirm = page.getByRole('button', { name: 'Rezervasyonu tamamla', exact: true });
  await expect(confirm).toBeEnabled();
  const keys = [], bodies = [];
  await page.route('**/api/reservations', async route => {
    keys.push(route.request().headers()['idempotency-key']);
    bodies.push(route.request().postDataJSON());
    if (keys.length === 1) {
      const committed = await route.fetch();
      expect(committed.status()).toBe(201);
      await route.abort('failed');
    } else await route.continue();
  });
  await confirm.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await confirm.click();
  await expect(page).toHaveURL('/rezervasyonlarim');
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy(); expect(keys[1]).toBe(keys[0]);
  expect(bodies[1]).toEqual(bodies[0]);
  expect(await system.models.Reservation.countDocuments({ eventId: demo.id, userId: user.id })).toBe(1);
});

test('koltuk seçimsiz etkinlikte ikiden çok bilet seçeneği, açıklama ve beşten fazla bilet', async ({ page }) => {
  await login(page, 'admin'); await page.goto('/yonetim/etkinlikler/yeni');
  await page.getByLabel('Başlık', { exact: true }).fill('Serbest katılım buluşması');
  await page.getByLabel('Tarih ve saat', { exact: true }).fill(localDateTime(new Date(Date.now() + 14 * 86400000)));
  await page.getByLabel('Mekân', { exact: true }).fill('Demo Alan');
  await page.getByLabel('Açıklama', { exact: true }).fill('Koltuk seçimsiz serbest katılım etkinliği açıklaması.');
  await page.getByLabel('Fiyat (TL)', { exact: true }).fill('100');
  await page.getByLabel('Bilet açıklaması', { exact: true }).fill('Numarasız giriş ve etkinlik katılımı.');
  for (let i = 2; i <= 3; i++) {
    await page.getByRole('button', { name: 'Bilet seçeneği ekle', exact: true }).click();
    const fieldset = page.getByRole('group', { name: `Bilet seçeneği ${i}`, exact: true });
    await fieldset.getByLabel('Bilet adı', { exact: true }).fill('Seçenek ' + i);
    await fieldset.getByLabel('Fiyat (TL)', { exact: true }).fill('200');
  }
  await page.getByRole('button', { name: 'Etkinliği oluştur', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Serbest katılım buluşması', exact: true })).toBeVisible();
  const saved = await system.models.Event.findOne({ title: 'Serbest katılım buluşması' });
  expect(saved.ticketTypes).toHaveLength(3);
  await page.getByRole('button', { name: 'Çıkış', exact: true }).click();
  await login(page); await page.goto(`/etkinlikler/${saved.id}`);
  await expect(page.getByText('Numarasız giriş ve etkinlik katılımı.', { exact: true })).toBeVisible();
  await page.getByLabel('Bilet adedi', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Rezervasyon yap', exact: true }).click();
  await expect(page.getByText('8 bilet', { exact: true })).toBeVisible();
});
test('mekân şablonu kategoriden bağımsız seçilir; kategori değişince blok fiyatları korunur', async ({ page }) => {
  await login(page, 'admin'); await page.goto('/yonetim/etkinlikler/yeni');
  await page.getByLabel('Başlık', { exact: true }).fill('Tiyatro sahnesinde konser');
  await page.getByLabel('Tarih ve saat', { exact: true }).fill(localDateTime(new Date(Date.now() + 14 * 86400000)));
  await page.getByLabel('Mekân', { exact: true }).fill('Ortak Sahne');
  await page.getByLabel('Açıklama', { exact: true }).fill('Aynı salonda farklı kategoriler için düzenlenen örnek etkinlik.');
  await page.getByLabel('Kategori', { exact: true }).selectOption('Sahne');
  await page.getByLabel('Katılım biçimi', { exact: true }).selectOption('assigned');
  const select = page.getByLabel('Şablon', { exact: true });
  await expect(select.locator('option')).toHaveCount(7);
  await select.selectOption({ label: 'Tiyatro salonu' });
  const templateId = await select.inputValue();
  for (const block of ['A', 'B', 'C', 'D', 'E', 'F']) await page.getByLabel(`${block} Blok fiyatı (TL)`, { exact: true }).fill('750');
  await page.getByLabel('Kategori', { exact: true }).selectOption('Müzik');
  await expect(select).toHaveValue(templateId);
  await expect(page.getByLabel('A Blok fiyatı (TL)', { exact: true })).toHaveValue('750');
  await page.getByRole('button', { name: 'Etkinliği oluştur', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tiyatro sahnesinde konser', exact: true })).toBeVisible();
  const created = await system.models.Event.findOne({ title: 'Tiyatro sahnesinde konser' });
  expect(created.category).toBe('Müzik');
  expect(created.seatingPlan.templateId).toBe(templateId);
  await page.goto(`/yonetim/etkinlikler/${created.id}/duzenle`);
  await page.getByLabel('Kategori', { exact: true }).selectOption('Spor');
  await expect(page.getByLabel('Şablon', { exact: true })).toHaveValue(templateId);
  await expect(page.getByLabel('A Blok fiyatı (TL)', { exact: true })).toHaveValue('750.00');
  await page.getByRole('button', { name: 'Değişiklikleri kaydet', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tiyatro sahnesinde konser', exact: true })).toBeVisible();
  const edited = await system.repositories.events.get(created.id);
  expect(edited.category).toBe('Spor');
  expect(edited.seatingPlan.templateId).toBe(templateId);
  expect(edited.ticketTypes.every(t => t.priceMinor === 75000)).toBe(true);
});
