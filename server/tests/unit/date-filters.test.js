import { describe, expect, it } from 'vitest';
import { sanitizeDateFilters, validFilterDate } from '../../../client/src/features/events/date-filters.js';

describe('URL tarih filtreleri', () => {
  it.each(['abc', '', '2027-02-29', '2027-02-30', '2027-13-01', '0000-01-01', '2027-01-01T00:00:00Z'])('geçersiz tarihi reddeder: %s', value => {
    expect(validFilterDate(value)).toBe(false);
    expect(sanitizeDateFilters(new URLSearchParams({ toDate: value })).has('toDate')).toBe(false);
  });
  it('artık gün dahil geçerli tarihleri korur', () => {
    expect(validFilterDate('2028-02-29')).toBe(true);
    expect(sanitizeDateFilters(new URLSearchParams('fromDate=2028-02-29&toDate=2028-03-01')).toString()).toBe('fromDate=2028-02-29&toDate=2028-03-01');
  });
  it('ters aralığı ve eski sayfa numarasını temizler; diğer filtreleri korur', () => {
    const source = new URLSearchParams('fromDate=2028-03-01&toDate=2028-02-29&search=konser&page=3');
    expect(sanitizeDateFilters(source).toString()).toBe('fromDate=2028-03-01&search=konser');
    expect(source.get('page')).toBe('3');
  });
});
