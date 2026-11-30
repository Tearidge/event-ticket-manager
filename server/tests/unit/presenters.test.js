import { describe, expect, it } from 'vitest';
import { presentEvent, presentReservation, presentEventPage } from '../../src/http/presenters.js';

describe('HTTP görsel sunumu', () => {
  it('yükleme metadata bilgisinden public ve sahiplik kontrollü farklı URL üretir', () => {
    const record = { id: 'record-1', imageInfo: { source: 'upload', updatedAt: new Date(123456789) } };
    expect(presentEvent(record)).toEqual({ id: 'record-1', imageUrl: '/api/events/record-1/image?v=123456789' });
    expect(presentReservation(record)).toEqual({ id: 'record-1', imageUrl: '/api/me/reservations/record-1/image?v=123456789' });
    expect(record.imageInfo.updatedAt).toEqual(new Date(123456789));
  });
  it('harici görseli korur, görselsiz kaydı null sunar ve metadata API listesine sızmaz', () => {
    const page = { page: 1, total: 2, pages: 1, items: [
      { id: 'a', imageInfo: { source: 'external', url: 'https://images.pexels.com/example.jpeg' } },
      { id: 'b', imageInfo: null },
    ] };
    expect(presentEventPage(page)).toEqual({ page: 1, total: 2, pages: 1, items: [
      { id: 'a', imageUrl: 'https://images.pexels.com/example.jpeg' }, { id: 'b', imageUrl: null },
    ] });
  });
});
