import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createSystem } from '../server/src/composition/create-system.js';
import { passwords } from '../server/src/infrastructure/auth/passwords.js';
import { localDateTime } from '../client/src/lib/format.js';
import { seedTemplates } from '../server/src/infrastructure/mongo/template-fixtures.js';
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
test('giriş, rezervasyon, iptal ve kalıcı bildirim', async ({ page }) => {
  await login(page);
  await page.getByRole('heading', { name: 'Mimari buluşması' }).click();
  await page.getByLabel('Bilet adedi', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Rezervasyon yap', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Rezervasyonun oluşturuldu' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mimari buluşması' })).toBeVisible();
  await page.getByRole('button', { name: 'Rezervasyonu iptal et', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Rezervasyonu iptal et', exact: true }).click();
  await expect(page.getByText('İptal edildi', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Bildirimler', exact: true }).click();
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
  expect((await system.repositories.events.get(created.id)).imageUrl).toBeNull();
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
  await login(page); await page.goto('/bildirimler');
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
