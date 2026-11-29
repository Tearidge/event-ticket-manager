import React from 'react';
import { ReservationLines } from '../../components/reservation-lines.jsx';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { money, statusLabel } from '../../lib/format.js';
import { Empty, ErrorMessage, Loading, useLoad } from '../../components/common.jsx';
export function AdminReservations() {
  const { id } = useParams(); const { data, loading, error } = useLoad(async () => ({ event: await api(`/admin/events/${id}`), reservations: await api(`/admin/events/${id}/reservations`) }), [id]);
  if (loading) return <Loading />; if (error) return <ErrorMessage error={error} />;
  const active = data.reservations.filter(r => r.status === 'confirmed');
  return <><Link className="back-link" to="/yonetim">Etkinlik yönetimine dön</Link><header className="page-heading"><span className="eyebrow">REZERVASYON ÖZETİ</span><h1>{data.event.title}</h1></header><div className="stats-grid"><div className="surface stat"><span>Aktif rezervasyon</span><strong>{active.length}</strong></div><div className="surface stat"><span>Rezerve bilet</span><strong>{active.reduce((s, r) => s + r.quantity, 0)}</strong></div><div className="surface stat"><span>Aktif rezervasyon tutarı</span><strong>{money(active.reduce((s, r) => s + r.totalMinor, 0))}</strong></div></div>{!data.reservations.length ? <Empty title="Henüz rezervasyon yok">Rezervasyonlar bu ekranda listelenecek.</Empty> : <div className="surface table-scroll"><table><thead><tr><th>Rezervasyon</th><th>Bilet türü</th><th>Adet</th><th>Tutar</th><th>Durum</th></tr></thead><tbody>{data.reservations.map(r => <tr key={r.id}><td>{r.id.slice(-8).toUpperCase()}</td><td>{r.ticketName}<ReservationLines reservation={r} /></td><td>{r.quantity}</td><td>{money(r.totalMinor)}</td><td><span className={`badge ${r.status}`}>{statusLabel(r.status)}</span></td></tr>)}</tbody></table></div>}</>;
}
