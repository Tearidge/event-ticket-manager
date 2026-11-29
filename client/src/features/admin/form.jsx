import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { categories, localDateTime, toMinor } from '../../lib/format.js';
import { ImagePicker } from './image-picker.jsx';
import { BlockOverview } from '../events/block-overview.jsx';
import { ErrorMessage, Loading, useLoad } from '../../components/common.jsx';

export function AdminEventForm() {
  const { id } = useParams();
  const { data, loading, error } = useLoad(async () => {
    const [event, templates] = await Promise.all([id ? api('/admin/events/' + id) : null, api('/seating-templates')]);
    return { event, templates };
  }, [id]);
  if (loading) return <Loading />;
  if (error) return <ErrorMessage error={error} />;
  return <EventForm key={id ?? 'new'} event={data.event} templates={data.templates} />;
}
function EventForm({ event, templates }) {
  const navigate = useNavigate();
  const locked = Boolean(event?.editRestrictions?.locked);
  const editable = event?.editRestrictions?.editable !== false;
  const [category, setCategory] = useState(event?.category ?? 'Müzik');
  const [mode, setMode] = useState(event?.bookingMode ?? 'quantity');
  const [templateId, setTemplateId] = useState(event?.seatingPlan?.templateId ?? '');
  const [tickets, setTickets] = useState(event?.bookingMode !== 'assigned' && event?.ticketTypes
    ? event.ticketTypes.map(t => ({ ...t, price: (t.priceMinor / 100).toFixed(2) }))
    : [{ name: 'Genel giriş', description: '', price: '', capacity: 80 }]);
  const [prices, setPrices] = useState(Object.fromEntries((event?.ticketTypes ?? []).filter(t => t.blockId)
    .map(t => [t.blockId, { price: (t.priceMinor / 100).toFixed(2), description: t.description ?? '' }])));
  const [imageChange, setImageChange] = useState(undefined);
  const [imageLoading, setImageLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const template = event?.seatingPlan?.templateId === templateId
    ? event.seatingPlan : templates.find(t => t.id === templateId);
  const effectiveTemplateId = template?.templateId ?? template?.id;
  const update = (index, key, value) => setTickets(items => items.map((t, i) => i === index ? { ...t, [key]: value } : t));
  const updatePrice = (block, key, value) => setPrices(items => ({
    ...items, [block.id]: { price: '', description: block.description ?? '', ...items[block.id], [key]: value },
  }));
  const submit = async e => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setError(null); setBusy(true);
    try {
      const booking = mode === 'assigned' ? {
        templateId: effectiveTemplateId,
        blockPrices: template.blocks.map(block => ({
          blockId: block.id, priceMinor: toMinor(prices[block.id]?.price ?? ''),
          description: prices[block.id]?.description ?? block.description ?? '',
        })),
      } : {
        ticketTypes: tickets.map(t => ({
          ...(t.id ? { id: t.id } : {}), name: t.name, description: t.description ?? '',
          priceMinor: toMinor(t.price), capacity: Number(t.capacity),
        })),
      };
      const body = {
        ...values, category, bookingMode: mode, ...booking,
        ...(imageChange !== undefined ? { image: imageChange } : {}),
        location: locked ? event.location : values.location,
        startsAt: locked ? event.startsAt : new Date(values.startsAt + ':00+03:00').toISOString(),
      };
      await api('/admin/events' + (event ? '/' + event.id : ''), { method: event ? 'PATCH' : 'POST', body });
      navigate('/yonetim');
    } catch (err) { setError(err); } finally { setBusy(false); }
  };
  return <>
    <Link className="back-link" to="/yonetim">Etkinlik yönetimine dön</Link>
    <header className="page-heading">
      <span className="eyebrow">PROGRAMINI ŞEKİLLENDİR</span>
      <h1>{event ? 'Etkinliği düzenle' : 'Yeni etkinlik'}</h1>
      <p className="muted">Rezervasyon veya aktif koltuk tutma varken tarih, mekân, yerleşim ve fiyatlar korunur. Bilet açıklamaları düzenlenebilir.</p>
      {locked && <p className="message" id="event-lock-help" role="status">{event.editRestrictions.reason === 'reservation-history' ? 'Rezervasyon geçmişi bulunduğu için' : 'Aktif koltuk tutma bulunduğu için'} tarih, mekân, katılım biçimi, şablon, bilet adı ve fiyatlar kilitli. Açıklama ve görseli düzenleyebilirsin.</p>}
      {!editable && <p className="message" role="status">Başlamış veya yayına kapalı etkinlik düzenlenemez.</p>}
    </header>
    <form className="event-form" onSubmit={submit}>
      <fieldset className="event-form-fields" disabled={!editable}>
      <section className="surface form-section">
        <h2>Etkinlik bilgileri</h2>
        <label className="field">Başlık<input name="title" minLength={3} maxLength={120} defaultValue={event?.title} required /></label>
        <div className="form-row">
          <div className="field"><label htmlFor="event-category">Kategori</label>
            <select id="event-category" value={category} onChange={e => setCategory(e.target.value)}>
              {categories.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="event-start">Tarih ve saat</label>
            <input id="event-start" type="datetime-local" name="startsAt" disabled={locked} aria-describedby={locked ? 'event-start-help event-lock-help' : 'event-start-help'} defaultValue={event ? localDateTime(event.startsAt) : ''} required />
            <small id="event-start-help">İstanbul saati (UTC+03:00)</small>
          </div>
        </div>
        <label className="field">Mekân<input name="location" disabled={locked} aria-describedby={locked ? 'event-lock-help' : undefined} minLength={3} maxLength={200} defaultValue={event?.location} required /></label>
        <label className="field">Açıklama<textarea name="description" minLength={20} maxLength={4000} rows={5} defaultValue={event?.description} required /></label>
      </section>
      <ImagePicker imageUrl={event?.imageUrl} onChange={setImageChange} onProcessing={setImageLoading} />
      <section className="surface form-section">
        <h2>Rezervasyon modeli</h2>
        <div className="field"><label htmlFor="booking-mode">Katılım biçimi</label>
          <select id="booking-mode" disabled={locked} aria-describedby={locked ? 'event-lock-help' : undefined} value={mode} onChange={e => setMode(e.target.value)}>
            <option value="quantity">Koltuk seçimsiz</option>
            <option value="assigned">Koltuklu</option>
          </select>
        </div>
        <p className="muted">{mode === 'assigned' ? 'Her blok için fiyat ve açıklama belirle. Kullanıcılar farklı bloklardan koltuk seçebilir; seçimlerini 5 dakika tutabilir.' : 'Numaralı koltuk seçilmez. Her bilet seçeneği için fiyat, açıklama ve kontenjan belirle.'}</p>
      </section>
      {mode === 'assigned' ? <section className="surface form-section">
        <h2>Koltuk şablonu ve blok fiyatları</h2>
        <div className="field"><label htmlFor="seating-template">Şablon</label>
          <select id="seating-template" disabled={locked} aria-describedby={locked ? 'event-lock-help' : undefined} value={effectiveTemplateId ?? ''} required onChange={e => { setTemplateId(e.target.value); setPrices({}); }}>
            <option value="">Şablon seçin</option>
            {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            {template && !templates.some(t => t.id === effectiveTemplateId) && <option value={effectiveTemplateId}>{template.name} (etkinlik kopyası)</option>}
          </select>
          <small>Tüm yerleşimler her kategoride kullanılabilir. Kategori değişikliği şablonu veya fiyatlarını sıfırlamaz.</small>
        </div>
        {!templates.length && !template ? <p role="alert">Şablon bulunamadı. Örnek verileri yükleyin.</p> : !template ? <p className="muted">Mekânın oturma düzenine uygun bir şablon seçin.</p> : <>
          <p className="muted">{template.blocks.length} blok · {template.blocks.reduce((sum, b) => sum + b.rows * b.seatsPerRow, 0)} koltuk. Fiyatlar bu etkinliğe özeldir.</p>
          <BlockOverview plan={template} />
          <div className="block-pricing-grid">{template.blocks.map(block => <fieldset className="ticket-form" key={block.id}>
            <legend>{block.name}</legend>
            <p className="muted">{block.rows} sıra × {block.seatsPerRow} koltuk · {block.rows * block.seatsPerRow} kişilik</p>
            <label className="field">{block.name} fiyatı (TL)<input disabled={locked} aria-describedby={locked ? 'event-lock-help' : undefined} inputMode="decimal" value={prices[block.id]?.price ?? ''} onChange={e => updatePrice(block, 'price', e.target.value)} placeholder="1000,00" required /></label>
            <div className="field"><label htmlFor={'block-description-' + block.id}>{block.name} bilet açıklaması</label><textarea id={'block-description-' + block.id} maxLength={1000} rows={2} value={prices[block.id]?.description ?? block.description ?? ''} onChange={e => updatePrice(block, 'description', e.target.value)} /></div>
          </fieldset>)}</div>
        </>}
      </section> : <section className="surface form-section">
        <h2>Bilet seçenekleri</h2>
        {tickets.map((t, index) => <fieldset className="ticket-form" key={t.id ?? index}>
          <legend>Bilet seçeneği {index + 1}</legend>
          <div className="form-row">
            <label className="field">Bilet adı<input disabled={locked} aria-describedby={locked ? 'event-lock-help' : undefined} value={t.name} onChange={e => update(index, 'name', e.target.value)} minLength={2} maxLength={50} required /></label>
            <label className="field">Fiyat (TL)<input disabled={locked} aria-describedby={locked ? 'event-lock-help' : undefined} inputMode="decimal" value={t.price} onChange={e => update(index, 'price', e.target.value)} placeholder="650,00" required /></label>
            <label className="field">Kapasite<input type="number" min={Math.max(1, t.reserved ?? 0)} max={100000} value={t.capacity} onChange={e => update(index, 'capacity', e.target.value)} required /></label>
          </div>
          <div className="field"><label htmlFor={'ticket-description-' + index}>Bilet açıklaması</label><textarea id={'ticket-description-' + index} maxLength={1000} rows={2} value={t.description ?? ''} onChange={e => update(index, 'description', e.target.value)} /></div>
          {tickets.length > 1 && <button type="button" disabled={locked} className="text-button danger-text" onClick={() => setTickets(items => items.filter((_, i) => i !== index))}>Bilet seçeneğini kaldır</button>}
        </fieldset>)}
        <button type="button" disabled={locked} className="button secondary" onClick={() => setTickets(items => [...items, { name: '', description: '', price: '', capacity: 20 }])}>Bilet seçeneği ekle</button>
      </section>}
      <ErrorMessage error={error} />
      <div className="form-actions"><Link className="button secondary" to="/yonetim">Vazgeç</Link>
        <button className="button" disabled={!editable || busy || imageLoading || mode === 'assigned' && !template}>{busy ? 'Kaydediliyor…' : event ? 'Değişiklikleri kaydet' : 'Etkinliği oluştur'}</button>
      </div>
      </fieldset>
    </form>
  </>;
}
