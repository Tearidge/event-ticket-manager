export const categories = ['Müzik', 'Teknoloji', 'Sanat', 'Sahne', 'Atölye'];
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
