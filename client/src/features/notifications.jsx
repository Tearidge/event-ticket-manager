import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, refreshNotifications } from '../lib/api.js';
import { dateTime } from '../lib/format.js';
import { ErrorMessage, Loading, Pagination, Empty, useLoad } from '../components/common.jsx';
import { useAuth } from './auth/context.jsx';

import './notifications.css';

const eventCancelled = notification => notification.dedupKey?.startsWith('event-cancel:');

export function NotificationMenu() {
  const { user } = useAuth(); const location = useLocation(); const [data, setData] = useState(null); const [error, setError] = useState(null);
  const [open, setOpen] = useState(false);
  const wrapper = useRef(null); const trigger = useRef(null); const closeButton = useRef(null);
  useEffect(() => {
    if (!user || !wrapper.current) return;
    const header = document.querySelector('.site-header');
    const update = () => wrapper.current?.style.setProperty('--notification-top', `${header.getBoundingClientRect().bottom + 8}px`);
    update(); const observer = new ResizeObserver(update); observer.observe(header);
    return () => observer.disconnect();
  }, [user?.id]);
  useEffect(() => {
    let active = true;
    const update = () => { if (user) api('/me/notifications').then(value => { if (active) { setData(value); setError(null); } }).catch(err => { if (active) setError(err); }); else setData(null); };
    update(); window.addEventListener('notifications:refresh', update);
    const focus = () => update(); window.addEventListener('focus', focus);
    return () => { active = false; window.removeEventListener('notifications:refresh', update); window.removeEventListener('focus', focus); };
  }, [user?.id, location.pathname]);
  useEffect(() => { setOpen(false); }, [location.pathname, user?.id]);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const outside = event => { if (!wrapper.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  if (!user) return null;
  const urgent = data?.items.some(n => !n.readAt && eventCancelled(n));
  return <div className="notification-menu" ref={wrapper}>
    <button ref={trigger} type="button" className={`notification-trigger ${urgent ? 'has-cancellation' : ''}`} aria-label="Bildirimler" aria-describedby="notification-unread-count" aria-expanded={open} aria-controls={open ? 'notification-preview' : undefined} title="Bildirimler" onClick={() => setOpen(value => !value)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" /><path d="M10 21h4" /></svg>
      {data?.unread > 0 && <span className="notification-count" aria-hidden="true">{data.unread > 99 ? '99+' : data.unread}</span>}
      <span className="sr-only" id="notification-unread-count">{data?.unread ?? 0} okunmamış bildirim</span>
    </button>
    {open && <section id="notification-preview" className="notification-preview" role="dialog" aria-label="Bildirim önizlemesi" onBlur={event => { if (event.relatedTarget && !wrapper.current?.contains(event.relatedTarget)) setOpen(false); }}>
      <div className="notification-preview-heading"><h2>Bildirimler</h2><button ref={closeButton} className="notification-close" aria-label="Bildirimleri kapat" onClick={() => { setOpen(false); trigger.current?.focus(); }}>×</button></div>
      {error ? <p role="alert">Bildirimler yüklenemedi. <button className="text-button" onClick={refreshNotifications}>Tekrar dene</button></p> : !data ? <Loading /> : !data.items.length ? <p className="notification-preview-empty">Henüz bir bildirim yok.</p> : <div className="notification-preview-list">{data.items.slice(0, 5).map(n => <article key={n.id} className={`notification-preview-item ${eventCancelled(n) ? 'event-cancelled' : ''} ${!n.readAt ? 'is-unread' : ''}`}>
        <span className="notification-preview-state">{eventCancelled(n) ? 'ETKİNLİK İPTALİ' : 'REZERVASYON'} · {n.readAt ? 'OKUNDU' : 'YENİ'}</span><h3>{n.title}</h3><p>{n.message}</p><time dateTime={n.createdAt}>{dateTime(n.createdAt)}</time>
      </article>)}</div>}
      <Link className="notification-view-all" to="/bildirimler" onClick={() => setOpen(false)}>Tüm bildirimler</Link>
    </section>}
  </div>;
}
export function NotificationsPage() {
  const [page, setPage] = useState(1); const { data, loading, error, reload } = useLoad(() => api(`/me/notifications?page=${page}`), [page]); const [actionError, setActionError] = useState(null); const [busy, setBusy] = useState(null);
  return <><header className="page-heading"><span className="eyebrow">HESAP GÜNCELLEMELERİ</span><h1>Bildirimler</h1><p className="muted">Etkinlik, rezervasyon ve iade duyuruların burada saklanır.</p></header><ErrorMessage error={actionError} />{loading ? <Loading /> : error ? <><ErrorMessage error={error} /><button className="button secondary" onClick={reload}>Tekrar dene</button></> : !data.items.length ? <Empty title="Henüz bir bildirim yok">Rezervasyonlarınla ilgili güncellemeleri burada göreceksin.</Empty> : <><div className="notification-list">{data.items.map(n => <article key={n.id} className={`notification surface ${!n.readAt ? 'unread' : ''} ${eventCancelled(n) ? 'event-cancelled' : ''}`}><div><span className="eyebrow">{n.readAt ? 'OKUNDU' : 'YENİ BİLDİRİM'}</span><h2>{n.title}</h2><p>{n.message}</p><small className="muted">{dateTime(n.createdAt)}</small></div>{!n.readAt && <button className="button secondary" disabled={busy === n.id} onClick={async () => { setBusy(n.id); setActionError(null); try { await api(`/me/notifications/${n.id}/read`, { method: 'POST' }); refreshNotifications(); reload(); } catch (err) { setActionError(err); } finally { setBusy(null); } }}>Okundu işaretle</button>}</article>)}</div><Pagination page={data.page} pages={data.pages} onChange={setPage} /></>}</>;
}
