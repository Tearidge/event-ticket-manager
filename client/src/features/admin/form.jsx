import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { categories, localDateTime, toMinor } from '../../lib/format.js';
import { ImagePicker } from './image-picker.jsx';
import { ErrorMessage, Loading, useLoad } from '../../components/common.jsx';

export function AdminEventForm() {
  const { id } = useParams();
  const { data, loading, error } = useLoad(() => id ? api(`/admin/events/${id}`) : Promise.resolve(null), [id]);
  if (loading) return <Loading />;
  if (error) return <ErrorMessage error={error} />;
  return <EventForm key={id ?? 'new'} event={data} />;
}
function EventForm({ event }) {
  const navigate = useNavigate(); const [tickets, setTickets] = useState(event?.ticketTypes.map(t => ({ ...t, price: (t.priceMinor / 100).toFixed(2) })) ?? [{ name: 'Genel giriş', price: '', capacity: 80 }]);
  const [imageChange, setImageChange] = useState(undefined);
  const [imageLoading, setImageLoading] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(null);
  const update = (index, key, value) => setTickets(items => items.map((t, i) => i === index ? { ...t, [key]: value } : t));
  return <><Link className="back-link" to="/yonetim">Etkinlik yönetimine dön</Link><header className="page-heading"><span className="eyebrow">PROGRAMINI ŞEKİLLENDİR</span><h1>{event ? 'Etkinliği düzenle' : 'Yeni etkinlik'}</h1><p className="muted">Rezervasyon varsa tarih, bilet adı ve fiyat korunur. Kapasite rezerve adedin altına inemez.</p></header>
    <form className="event-form" onSubmit={async e => { e.preventDefault(); const values = Object.fromEntries(new FormData(e.currentTarget)); setError(null); setBusy(true); try {
      const body = { ...values, ...(imageChange !== undefined ? { image: imageChange } : {}), startsAt: new Date(`${values.startsAt}:00+03:00`).toISOString(), ticketTypes: tickets.map(t => ({ ...(t.id ? { id: t.id } : {}), name: t.name, priceMinor: toMinor(t.price), capacity: Number(t.capacity) })) };
      await api(`/admin/events${event ? `/${event.id}` : ''}`, { method: event ? 'PATCH' : 'POST', body }); navigate('/yonetim');
    } catch (err) { setError(err); } finally { setBusy(false); } }}>
      <section className="surface form-section"><h2>Etkinlik bilgileri</h2><label className="field">Başlık<input name="title" minLength={3} maxLength={120} defaultValue={event?.title} required /></label><div className="form-row"><div className="field"><label htmlFor="event-category">Kategori</label><select id="event-category" name="category" defaultValue={event?.category ?? 'Müzik'}>{categories.map(c => <option key={c}>{c}</option>)}</select></div><div className="field"><label htmlFor="event-start">Tarih ve saat</label><input id="event-start" type="datetime-local" name="startsAt" aria-describedby="event-start-help" defaultValue={event ? localDateTime(event.startsAt) : ''} required /><small id="event-start-help">İstanbul saati (UTC+03:00)</small></div></div><label className="field">Mekân<input name="location" minLength={3} maxLength={200} defaultValue={event?.location} required /></label><label className="field">Açıklama<textarea name="description" minLength={20} maxLength={4000} rows={6} defaultValue={event?.description} required /></label></section>
      <ImagePicker imageUrl={event?.imageUrl} onChange={setImageChange} onProcessing={setImageLoading} />
      <section className="surface form-section"><div className="section-heading"><h2>Biletler</h2><span className="muted">En fazla 2 tür</span></div>{tickets.map((t, index) => <fieldset className="ticket-form" key={t.id ?? index}><legend>Bilet türü {index + 1}</legend><div className="form-row"><label className="field">Bilet adı<input value={t.name} onChange={e => update(index, 'name', e.target.value)} minLength={2} maxLength={50} required /></label><label className="field">Fiyat (TL)<input inputMode="decimal" value={t.price} onChange={e => update(index, 'price', e.target.value)} placeholder="650,00" required /></label><label className="field">Kapasite<input type="number" min={Math.max(1, t.reserved ?? 0)} max={100000} value={t.capacity} onChange={e => update(index, 'capacity', e.target.value)} required /></label></div>{tickets.length > 1 && <button type="button" className="text-button danger-text" onClick={() => setTickets(items => items.filter((_, i) => i !== index))}>Bilet türünü kaldır</button>}</fieldset>)}{tickets.length < 2 && <button type="button" className="button secondary" onClick={() => setTickets(items => [...items, { name: '', price: '', capacity: 20 }])}>Bilet türü ekle</button>}</section>
      <ErrorMessage error={error} /><div className="form-actions"><Link className="button secondary" to="/yonetim">Vazgeç</Link><button className="button" disabled={busy || imageLoading}>{busy ? 'Kaydediliyor…' : event ? 'Değişiklikleri kaydet' : 'Etkinliği oluştur'}</button></div>
    </form></>;
}
