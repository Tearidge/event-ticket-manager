export { categories } from '../../../shared/seating.js';
export const money = amount => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 }).format(amount / 100);
export const dateTime = value => new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(value));
export const shortDate = value => new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(value));
export const dayNumber = value => new Intl.DateTimeFormat('tr-TR', { day: '2-digit', timeZone: 'Europe/Istanbul' }).format(new Date(value));
export const monthName = value => new Intl.DateTimeFormat('tr-TR', { month: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(value));
export const localDateTime = value => {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
  return parts.replace(' ', 'T');
};
export function toMinor(value) {
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(value)) throw new Error('Fiyatı en fazla iki ondalık basamakla girin.');
  const [whole, fraction = ''] = value.replace(',', '.').split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount) || amount > 100000000) throw new Error('Fiyat izin verilen aralığın dışında.');
  return amount;
}
export const statusLabel = value => ({ active: 'Aktif', cancelled: 'İptal edildi', removed: 'Yayından kaldırıldı', confirmed: 'Onaylandı' })[value] ?? value;

export function currentWeekRange(now = new Date()) {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const monday = new Date(date + 'T12:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(sunday.getUTCDate() + 6);
  return { fromDate: monday.toISOString().slice(0, 10), toDate: sunday.toISOString().slice(0, 10) };
}
