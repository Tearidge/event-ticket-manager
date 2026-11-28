import React, { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { dateTime, money } from '../../lib/format.js';
import { ErrorMessage, Loading, useLoad } from '../../components/common.jsx';
import { useAuth } from '../auth/context.jsx';
import { EventCover } from './cover.jsx';

export function EventDetail() {
  const { id } = useParams(); const navigate = useNavigate(); const { user } = useAuth();
  const { data: event, loading, error, reload } = useLoad(() => api(`/events/${id}`), [id]);
  const [ticketId, setTicketId] = useState(''); const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false); const [submitError, setSubmitError] = useState(null);
  const requestKey = useRef(crypto.randomUUID());
  if (loading) return <Loading />;
  if (error) return <><Link className="back-link" to="/">Etkinliklere dön</Link><ErrorMessage error={error} /><button className="button secondary" onClick={reload}>Tekrar dene</button></>;
  const ticket = event.ticketTypes.find(t => t.id === ticketId) ?? event.ticketTypes[0];
  const remaining = ticket.capacity - ticket.reserved; const started = new Date(event.startsAt) <= new Date();
  return <><Link to="/" className="back-link">Tüm etkinlikler</Link><div className="detail-layout"><article className="detail-content"><EventCover imageUrl={event.imageUrl} title={event.title} category={event.category} large /><div className="detail-title"><span className="eyebrow">{event.category}</span><h1>{event.title}</h1><p className="muted">Bir araya gelmek için güzel bir neden.</p></div><div className="event-facts"><div><span className="eyebrow">TARİH VE SAAT</span><strong>{dateTime(event.startsAt)}</strong><small>İstanbul saati · UTC+03:00</small></div><div><span className="eyebrow">MEKÂN</span><strong>{event.location}</strong></div></div><section className="event-description"><h2>Etkinlik hakkında</h2><p>{event.description}</p></section></article>
    <aside className="booking-panel surface"><span className="eyebrow">DENEYİMİNİ PLANLA</span><h2>Yerini ayır</h2><p className="muted">Biletini seç, takvimine ekle.</p><form onSubmit={async e => { e.preventDefault(); if (!user) { navigate('/giris', { state: { from: `/etkinlikler/${id}` } }); return; } setBusy(true); setSubmitError(null); try { await api('/reservations', { method: 'POST', key: requestKey.current, body: { eventId: id, ticketTypeId: ticket.id, quantity } }); navigate('/rezervasyonlarim', { state: { success: 'Rezervasyonun oluşturuldu. Güzel bir etkinlik olsun.' } }); } catch (err) { setSubmitError(err); } finally { setBusy(false); } }}>
      <fieldset className="ticket-options"><legend>Bilet türü</legend>{event.ticketTypes.map(t => <label className={`ticket-option ${ticket.id === t.id ? 'selected' : ''}`} key={t.id}><input type="radio" name="ticketType" checked={ticket.id === t.id} onChange={() => { setTicketId(t.id); setQuantity(1); requestKey.current = crypto.randomUUID(); setSubmitError(null); }} /><span><strong>{t.name}</strong><small>{t.capacity - t.reserved > 0 ? `${t.capacity - t.reserved} bilet kaldı` : 'Tükendi'}</small></span><strong>{money(t.priceMinor)}</strong></label>)}</fieldset>
      <div className="field"><label htmlFor="ticket-quantity">Bilet adedi</label><select id="ticket-quantity" value={quantity} onChange={e => { setQuantity(Number(e.target.value)); requestKey.current = crypto.randomUUID(); setSubmitError(null); }}>{Array.from({ length: Math.max(1, Math.min(5, remaining)) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1} bilet</option>)}</select></div>
      <div className="booking-total"><span>Toplam</span><strong>{money(ticket.priceMinor * quantity)}</strong></div><ErrorMessage error={submitError} /><button className="button full" disabled={busy || remaining < 1 || started}>{busy ? 'Rezervasyon yapılıyor…' : started ? 'Etkinlik başladı' : remaining < 1 ? 'Bu bilet türü tükendi' : user ? 'Rezervasyon yap' : 'Giriş yap ve yerini ayır'}</button><p className="booking-note">Etkinlik başlayana kadar rezervasyonunu iptal edebilirsin. İptal durumunda tutarın iade edileceği bildirilir.</p>
    </form></aside></div></>;
}
