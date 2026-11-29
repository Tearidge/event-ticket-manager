import React, { useState } from 'react';
import { EventCover } from '../events/cover.jsx';
import { ReservationLines } from '../../components/reservation-lines.jsx';
import { Link, useLocation } from 'react-router-dom';
import { api, refreshNotifications } from '../../lib/api.js';
import { dateTime, money, statusLabel } from '../../lib/format.js';
import { ConfirmDialog, Empty, ErrorMessage, Loading, useLoad } from '../../components/common.jsx';

export function ReservationsPage() {
  const { state } = useLocation(); const { data, loading, error, reload } = useLoad(() => api('/me/reservations'));
  const [cancel, setCancel] = useState(null); const [success, setSuccess] = useState(state?.success);
  return <><header className="page-heading"><span className="eyebrow">SENİN TAKVİMİN</span><h1>Rezervasyonlarım</h1><p className="muted">Planladığın buluşmalar ve geçmiş rezervasyonların.</p></header>{success && <div className="message success" role="status">{success}</div>}
    {loading ? <Loading /> : error ? <><ErrorMessage error={error} /><button className="button secondary" onClick={reload}>Tekrar dene</button></> : !data.length ? <Empty title="Takvimin yeni deneyimlere açık">İlk buluşmanı seçmek için <Link to="/">etkinlikleri keşfet</Link>.</Empty> : <div className="reservation-list">{data.map(r => <article className="reservation surface reservation-with-image" key={r.id}><div className="reservation-media"><EventCover imageUrl={r.imageUrl} title={r.eventTitle} category={r.category} /></div><div className="reservation-main"><span className={`badge ${r.status}`}>{statusLabel(r.status)}</span><h2>{r.eventTitle}</h2><p>{dateTime(r.startsAt)}</p><p className="muted">{r.location}</p><div className="reservation-meta"><span>{r.ticketName}</span><span>{r.quantity} bilet</span><strong>{money(r.totalMinor)}</strong></div><ReservationLines reservation={r} />{r.status === 'cancelled' && <div className="cancel-info"><p>{r.cancelReason}</p><p>{money(r.totalMinor)} tutarındaki ödemeniz iade edilecektir.</p></div>}</div><div className="reservation-actions">{r.status === 'confirmed' && new Date(r.startsAt) > new Date() && <button className="button secondary" onClick={() => setCancel(r)}>Rezervasyonu iptal et</button>}<small>Rezervasyon: {r.id.slice(-8).toUpperCase()}</small></div></article>)}</div>}
    {cancel && <ConfirmDialog title="Rezervasyon iptal edilsin mi?" label="Rezervasyonu iptal et" onClose={() => setCancel(null)} onConfirm={async () => { await api(`/reservations/${cancel.id}/cancel`, { method: 'POST' }); setSuccess('Rezervasyonun iptal edildi. İade bildirimi hesabına eklendi.'); refreshNotifications(); reload(); }}><p>{cancel.eventTitle} için {cancel.quantity} bilet iptal edilecek. {money(cancel.totalMinor)} tutarındaki ödemenin iade edileceği bildirilecek.</p></ConfirmDialog>}
  </>;
}
