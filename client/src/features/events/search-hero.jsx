import React from 'react';
import './search-hero.css';

const ribbon = 'ETKİNLİĞİ KAÇIRMA · '.repeat(10);
export function SearchHero({ value, onChange, onSubmit, onQuickSearch }) {
  return <section className="search-hero" aria-label="Etkinlik ara">
    <div className="search-hero__ribbon" aria-hidden="true"><div className="search-hero__ribbon-inner"><span>{ribbon}</span><span>{ribbon}</span></div></div>
    <div className="search-hero__content">
      <h1>Unutulmaz Anlar,<br />Bir Tık Uzağında</h1>
      <p className="search-hero__subtitle">Konserlerden tiyatroya, festivallerden spor müsabakalarına — hayalindeki etkinliğe hemen bilet al.</p>
      <form className="hero-search" role="search" onSubmit={event => { event.preventDefault(); onSubmit(); }}>
        <span className="hero-search__icon" aria-hidden="true"><svg width="23" height="23" viewBox="0 0 24 24" fill="none"><circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth="1.8" /><path d="m15.5 15.5 5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></span>
        <label className="sr-only" htmlFor="event-search">Etkinlik veya mekân ara</label>
        <input id="event-search" type="search" value={value} onChange={event => onChange(event.target.value)} placeholder="Etkinlik veya mekân ara..." maxLength={100} />
        <button type="submit" className="hero-search__button">Ara</button>
      </form>
      <nav className="search-hero__tags" aria-label="Popüler aramalar"><span>Popüler:</span>
        <button type="button" onClick={() => onQuickSearch('concerts')}>Konserler</button>
        <button type="button" onClick={() => onQuickSearch('istanbul')}>İstanbul</button>
        <button type="button" onClick={() => onQuickSearch('theatre')}>Tiyatro</button>
        <button type="button" onClick={() => onQuickSearch('week')}>Bu Hafta</button>
        <button type="button" onClick={() => onQuickSearch('festival')}>Festival</button>
      </nav>
    </div>
  </section>;
}
