import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { dateTime, money } from '../../lib/format.js';
import { ErrorMessage, Loading, useLoad } from '../../components/common.jsx';
import { useAuth } from '../auth/context.jsx';
import { EventCover } from './cover.jsx';
import { SeatedBooking } from './seated-booking.jsx';
import './detail.css';

export function EventDetail() {
  const { id } = useParams();
  const wrapper = useRef(null);
  const [active, setActive] = useState('detay');
  const { data: event, loading, error, reload } = useLoad(() => api('/events/' + id), [id]);
  useEffect(() => {
    if (!event || !wrapper.current) return;
    const header = document.querySelector('.site-header');
    const updateHeader = () => wrapper.current?.style.setProperty('--detail-header-height', `${header.getBoundingClientRect().height}px`);
    updateHeader();
    const observer = new ResizeObserver(updateHeader);
    observer.observe(header);
    const updateSection = () => {
      const offset = header.getBoundingClientRect().height + 80;
      const sections = [...wrapper.current.querySelectorAll('[data-detail-section]')];
      const passed = sections.filter(section => section.getBoundingClientRect().top <= offset);
      setActive(passed.at(-1)?.id ?? 'detay');
    };
    updateSection();
    window.addEventListener('scroll', updateSection, { passive: true });
    return () => { observer.disconnect(); window.removeEventListener('scroll', updateSection); };
  }, [event]);
  if (loading) return <Loading />;
  if (error) return <div className="container"><Link className="back-link" to="/">Etkinliklere dön</Link><ErrorMessage error={error} /><button className="button secondary" onClick={reload}>Tekrar dene</button></div>;
  const assigned = event.bookingMode === 'assigned';
  const lowestPrice = Math.min(...event.ticketTypes.map(ticket => ticket.priceMinor));
  const jump = (target) => {
    setActive(target);
    document.getElementById(target)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  };
  return <div className="event-detail-page" ref={wrapper}>
    <section className="event-detail-hero" aria-labelledby="event-title">
      <div className="event-detail-hero__art"><EventCover imageUrl={event.imageUrl} title={event.title} category={event.category} large /></div>
      <div className="container event-detail-hero__inner">
        <div className="event-detail-hero__content">
          <Link to="/" className="event-detail-back">Tüm etkinlikler <span aria-hidden="true">↗</span></Link>
          <div className="event-detail-badges"><span>{event.category}</span><span>{assigned ? 'Koltuklu' : 'Koltuk seçimsiz'}</span></div>
          <h1 id="event-title">{event.title}</h1>
          <p className="event-detail-hero__summary">{event.description}</p>
          <p className="event-detail-hero__meta"><time dateTime={event.startsAt}>{dateTime(event.startsAt)}</time><span>{event.location}</span></p>
          <button className="button" onClick={() => jump('biletler')}>Biletini al</button>
        </div>
      </div>
    </section>
    <nav className="event-detail-tabs" aria-label="Etkinlik menüsü"><div className="container">
      {[['detay', 'Detay'], ['biletler', 'Biletler'], ['kurallar', 'Etkinlik Kuralları']].map(([target, label]) => <button key={target} className={active === target ? 'active' : ''} aria-current={active === target ? 'location' : undefined} onClick={() => jump(target)}>{label}</button>)}
    </div></nav>
    <div className="container event-detail-body">
      <article className="surface event-detail-card">
        <section id="detay" data-detail-section className="event-detail-section">
          <h2>Etkinlik hakkında</h2><p className="event-detail-description">{event.description}</p>
          <dl className="event-detail-facts">
            <div><dt>Etkinlik türü</dt><dd>{event.category}</dd></div>
            <div><dt>Tarih ve saat</dt><dd><time dateTime={event.startsAt}>{dateTime(event.startsAt)}</time><small>İstanbul saati · UTC+03:00</small></dd></div>
            <div><dt>Mekân</dt><dd>{event.location}</dd></div>
            <div><dt>Katılım biçimi</dt><dd>{assigned ? 'Blok ve koltuk seçimi' : 'Koltuk seçimsiz katılım'}</dd></div>
          </dl>
        </section>
        <div className="event-detail-notice"><span aria-hidden="true">ⓘ</span> Biletini almadan önce katılım ve iptal bilgilerini incele.</div>
        <section id="kurallar" data-detail-section className="event-detail-section">
          <h2>Etkinlik Kuralları</h2>
          <ul className="event-detail-rules">
            <li>{assigned ? 'Biletin, seçtiğin blok ve koltuk için geçerlidir. Koltuklar rezervasyon tamamlanana kadar 5 dakika tutulur.' : 'Bu etkinlikte koltuk seçimi yapılmaz. Seçtiğin bilet türü ve adet üzerinden katılabilirsin.'}</li>
            <li>Rezervasyonunu etkinlik başlayana kadar hesabından iptal edebilirsin.</li>
            <li>İptalde ödediğin tutarın iade edileceği site içi bildirimle iletilir.</li>
          </ul>
        </section>
      </article>
      <div className="event-detail-sidebar">
        {event.imageUrl && <div className="surface event-detail-poster" aria-hidden="true"><img src={event.imageUrl} alt="" onError={e => { e.currentTarget.parentElement.hidden = true; }} /></div>}
        <aside className="surface event-detail-quick">
          <h2>Hızlı bilet al</h2><p className="event-detail-price"><strong>{money(lowestPrice)}</strong><span>'den başlayan fiyatlarla</span></p>
          <p className="muted">{assigned ? 'Blok fiyatlarını incele, koltuğunu seç ve yerini ayır.' : 'Bilet seçeneklerini incele ve katılmak istediğin adedi seç.'}</p>
          <button className="button full" onClick={() => jump('biletler')}>{assigned ? 'Koltuk seç ve bilet al' : 'Bilet seç'}</button>
        </aside>
      </div>
    </div>
    <section id="biletler" data-detail-section className="container event-detail-tickets">
      <h2>Biletler ve fiyatlar</h2><p className="muted">{dateTime(event.startsAt)} · {event.location}</p>
      {assigned ? <SeatedBooking key={id} event={event} /> : <QuantityBooking key={id} event={event} />}
    </section>
  </div>;
}
function QuantityBooking({ event }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [ticketId, setTicketId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const key = useRef(crypto.randomUUID());
  const ticket = event.ticketTypes.find(t => t.id === ticketId) ?? event.ticketTypes[0];
  const remaining = ticket.capacity - ticket.reserved;
  const started = new Date(event.startsAt) <= new Date();
  return <aside className="booking-panel surface">
    <span className="eyebrow">DENEYİMİNİ PLANLA</span><h2>Yerini ayır</h2>
    <p className="muted">Koltuk seçimsiz katılım. Biletini ve adedini seç.</p>
    <form onSubmit={async e => {
      e.preventDefault();
      if (!user) { navigate('/giris', { state: { from: '/etkinlikler/' + event.id } }); return; }
      setBusy(true); setError(null);
      try {
        await api('/reservations', { method: 'POST', key: key.current, body: { eventId: event.id, ticketTypeId: ticket.id, quantity } });
        navigate('/rezervasyonlarim', { state: { success: 'Rezervasyonun oluşturuldu. Güzel bir etkinlik olsun.' } });
      } catch (err) { setError(err); } finally { setBusy(false); }
    }}>
      <fieldset className="ticket-options"><legend>Bilet seçeneği</legend>
        {event.ticketTypes.map(t => <label className={'ticket-option ' + (ticket.id === t.id ? 'selected' : '')} key={t.id}>
          <input type="radio" name="ticketType" checked={ticket.id === t.id} onChange={() => { setTicketId(t.id); setQuantity(1); key.current = crypto.randomUUID(); setError(null); }} />
          <span><strong>{t.name}</strong>{t.description && <small className="ticket-description">{t.description}</small>}<small>{t.capacity - t.reserved > 0 ? (t.capacity - t.reserved) + ' bilet kaldı' : 'Tükendi'}</small></span>
          <strong>{money(t.priceMinor)}</strong>
        </label>)}
      </fieldset>
      <div className="field"><label htmlFor="ticket-quantity">Bilet adedi</label>
        <input id="ticket-quantity" type="number" min={1} max={Math.max(1, remaining)} step={1} required value={quantity} onChange={e => { setQuantity(e.target.value === '' ? '' : Number(e.target.value)); key.current = crypto.randomUUID(); setError(null); }} />
        <small>Kontenjan: {remaining} bilet. Rezervasyon başına ek adet sınırı yok.</small>
      </div>
      <div className="booking-total"><span>Toplam</span><strong>{money(ticket.priceMinor * Number(quantity))}</strong></div>
      <ErrorMessage error={error} />
      <button className="button full" disabled={busy || remaining < 1 || started}>{busy ? 'Rezervasyon yapılıyor…' : started ? 'Etkinlik başladı' : remaining < 1 ? 'Bu bilet seçeneği tükendi' : user ? 'Rezervasyon yap' : 'Giriş yap ve yerini ayır'}</button>
      <p className="booking-note">Etkinlik başlayana kadar rezervasyonunu iptal edebilirsin. İptal durumunda tutarın iade edileceği bildirilir.</p>
    </form>
  </aside>;
}
