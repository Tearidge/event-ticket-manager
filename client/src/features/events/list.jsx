import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { categories, dayNumber, monthName, money, currentWeekRange } from '../../lib/format.js';
import { Empty, ErrorMessage, Loading, Pagination, useLoad } from '../../components/common.jsx';
import { EventCover } from './cover.jsx';
import { SearchHero } from './search-hero.jsx';

export function EventList() {
  const [params, setParams] = useSearchParams(); const [filtersOpen, setFiltersOpen] = useState(false);
  const [search, setSearch] = useState(params.get('search') ?? '');
  const searchParam = params.get('search') ?? '';
  useEffect(() => { setSearch(searchParam); }, [searchParam]);
  const query = new URLSearchParams(params);
  query.delete('fromDate'); query.delete('toDate');
  if (params.get('fromDate')) query.set('from', `${params.get('fromDate')}T00:00:00+03:00`);
  if (params.get('toDate')) { const end = new Date(`${params.get('toDate')}T00:00:00+03:00`); end.setUTCDate(end.getUTCDate() + 1); query.set('to', end.toISOString()); }
  const { data, loading, error, reload } = useLoad(() => api(`/events?${query}`), [params.toString()]);
  const change = (key, value) => { const next = new URLSearchParams(params); next.delete('page'); value ? next.set(key, value) : next.delete(key); setParams(next); };
  const quickSearch = key => {
    const next = new URLSearchParams(params);
    next.delete('page');
    if (key === 'concerts') next.set('category', 'Müzik');
    if (key === 'theatre') next.set('category', 'Sahne');
    if (key === 'istanbul' || key === 'festival') next.set('search', key === 'istanbul' ? 'İstanbul' : 'Festival');
    if (key === 'week') {
      const range = currentWeekRange();
      next.set('fromDate', range.fromDate); next.set('toDate', range.toDate);
    }
    setParams(next);
  };
  return <>
    <SearchHero value={search} onChange={setSearch} onSubmit={() => change('search', search.trim())} onQuickSearch={quickSearch} />
    <div className="container home-catalog">

    <div className="catalog-layout"><aside className="filters"><button className="filter-toggle button secondary" onClick={() => setFiltersOpen(v => !v)} aria-expanded={filtersOpen} aria-controls="filter-fields">Filtreler</button><div id="filter-fields" className={filtersOpen ? 'filter-fields open' : 'filter-fields'}><div className="filter-heading"><h2>Filtreler</h2><button className="text-button" onClick={() => { setSearch(''); setParams({}); }}>Temizle</button></div>
      <fieldset><legend>Kategori</legend><label className="radio-label"><input type="radio" name="category" checked={!params.get('category')} onChange={() => change('category', '')} />Tüm etkinlikler</label>{categories.map(category => <label className="radio-label" key={category}><input type="radio" name="category" checked={params.get('category') === category} onChange={() => change('category', category)} />{category}</label>)}</fieldset>
      <fieldset><legend>Tarih aralığı</legend><label className="field">Başlangıç<input type="date" value={params.get('fromDate') ?? ''} onChange={e => change('fromDate', e.target.value)} /></label><label className="field">Bitiş<input type="date" min={params.get('fromDate') ?? undefined} value={params.get('toDate') ?? ''} onChange={e => change('toDate', e.target.value)} /></label></fieldset><p className="filter-note">Tüm saatler İstanbul<br />(UTC+03:00) saat dilimindedir.</p>
    </div></aside><section className="catalog" aria-label="Etkinlikler"><div className="section-heading"><h2>{params.get('category') || 'Yaklaşan etkinlikler'}</h2><span className="muted">{data ? `${data.total} etkinlik` : 'Etkinlikler'}</span></div>
      {loading ? <Loading /> : error ? <><ErrorMessage error={error} /><button className="button secondary" onClick={reload}>Tekrar dene</button></> : data.items.length === 0 ? <Empty title="Biraz daha geniş bakalım">Bu filtrelerle etkinlik bulunamadı. Başka bir tarih veya kategori deneyebilirsin.</Empty> : <div className="event-grid">{data.items.map(event => {
        const soldOut = event.ticketTypes.every(t => t.reserved >= t.capacity); const price = Math.min(...event.ticketTypes.map(t => t.priceMinor));
        return <Link className="event-card" to={`/etkinlikler/${event.id}`} key={event.id}><EventCover imageUrl={event.imageUrl} title={event.title} category={event.category} /><div className="card-body"><div className="card-info"><span className="eyebrow category-label">{event.category}</span><h3>{event.title}</h3><p className="muted card-location">{event.location}</p></div><div className="date-tile"><strong>{dayNumber(event.startsAt)}</strong><span>{monthName(event.startsAt)}</span></div></div><div className="card-footer"><span className={soldOut ? 'sold-out' : 'price'}>{soldOut ? 'Biletler tükendi' : price === 0 ? 'Ücretsiz' : money(price)}{!soldOut && price > 0 && <small>’den başlayan</small>}</span><span className="card-detail">Detayları gör</span></div></Link>;
      })}</div>}
      {data && <Pagination page={data.page} pages={data.pages} onChange={page => { const next = new URLSearchParams(params); next.set('page', page); setParams(next); }} />}
    </section></div>
    </div>
  </>;
}
