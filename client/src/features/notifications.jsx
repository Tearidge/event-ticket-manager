import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../lib/api.js';
import { dateTime } from '../lib/format.js';
import { ErrorMessage, Loading, Pagination, Empty, useLoad } from '../components/common.jsx';
import { useAuth } from './auth/context.jsx';

export function NotificationNotice() {
  const { user } = useAuth(); const location = useLocation(); const [data, setData] = useState(null); const [error, setError] = useState(null);
  useEffect(() => {
    let active = true;
    const update = () => { if (user) api('/me/notifications').then(value => { if (active) { setData(value); setError(null); } }).catch(err => { if (active) setError(err); }); else setData(null); };
    update(); window.addEventListener('notifications:refresh', update);
    const focus = () => update(); window.addEventListener('focus', focus);
    return () => { active = false; window.removeEventListener('notifications:refresh', update); window.removeEventListener('focus', focus); };
  }, [user?.id, location.pathname]);
  if (error && user) return <div className="notification-notice">Bildirimler yüklenemedi. <Link to="/bildirimler">Tekrar kontrol et</Link></div>;
  if (!data?.unread || location.pathname === '/bildirimler') return null;
  return <aside className="notification-notice" aria-label="Okunmamış bildirimler"><strong>{data.unread} okunmamış bildirimin var.</strong><span>Rezervasyon ve iade duyurularını kontrol et.</span><Link to="/bildirimler">Bildirimleri görüntüle</Link></aside>;
}
export function NotificationsPage() {
  const [page, setPage] = useState(1); const { data, loading, error, reload } = useLoad(() => api(`/me/notifications?page=${page}`), [page]); const [actionError, setActionError] = useState(null); const [busy, setBusy] = useState(null);
  return <><header className="page-heading"><span className="eyebrow">HESAP GÜNCELLEMELERİ</span><h1>Bildirimler</h1><p className="muted">Etkinlik, rezervasyon ve iade duyuruların burada saklanır.</p></header><ErrorMessage error={actionError} />{loading ? <Loading /> : error ? <><ErrorMessage error={error} /><button className="button secondary" onClick={reload}>Tekrar dene</button></> : !data.items.length ? <Empty title="Henüz bir bildirim yok">Rezervasyonlarınla ilgili güncellemeleri burada göreceksin.</Empty> : <><div className="notification-list">{data.items.map(n => <article key={n.id} className={`notification surface ${!n.readAt ? 'unread' : ''}`}><div><span className="eyebrow">{n.readAt ? 'OKUNDU' : 'YENİ BİLDİRİM'}</span><h2>{n.title}</h2><p>{n.message}</p><small className="muted">{dateTime(n.createdAt)}</small></div>{!n.readAt && <button className="button secondary" disabled={busy === n.id} onClick={async () => { setBusy(n.id); setActionError(null); try { await api(`/me/notifications/${n.id}/read`, { method: 'POST' }); reload(); } catch (err) { setActionError(err); } finally { setBusy(null); } }}>Okundu işaretle</button>}</article>)}</div><Pagination page={data.page} pages={data.pages} onChange={setPage} /></>}</>;
}
