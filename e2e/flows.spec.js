import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createSystem } from '../server/src/composition/create-system.js';
import { passwords } from '../server/src/infrastructure/auth/passwords.js';
import { localDateTime } from '../client/src/lib/format.js';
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
  await page.getByLabel('Bilet adedi', { exact: true }).selectOption('2');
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
  await page.getByRole('button', { name: 'Etkinliği oluştur', exact: true }).click();
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Yeni sanat buluşması', exact: true }) });
  await card.getByRole('link', { name: 'Düzenle', exact: true }).click();
  await page.getByLabel('Başlık', { exact: true }).fill('Düzenlenen sanat buluşması');
  await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
  const updated = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Düzenlenen sanat buluşması' }) });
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
