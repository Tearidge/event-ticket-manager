import React, { useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './lib/api.js';
import { useAuth, Protected } from './features/auth/context.jsx';
import { AuthPage } from './features/auth/page.jsx';
import { AccountPage } from './features/auth/account.jsx';
import { EventList } from './features/events/list.jsx';
import { EventDetail } from './features/events/detail.jsx';
import { ReservationsPage } from './features/reservations/page.jsx';
import { NotificationNotice, NotificationsPage } from './features/notifications.jsx';
import { AdminList } from './features/admin/list.jsx';
import { AdminEventForm } from './features/admin/form.jsx';
import { AdminReservations } from './features/admin/reservations.jsx';
import { Empty, ErrorMessage } from './components/common.jsx';

function Header() {
  const { user, setUser, loading } = useAuth(); const navigate = useNavigate();
  const [busy, setBusy] = useState(false); const [error, setError] = useState(null);
  return <><header className="site-header"><div className="nav-inner"><Link className="brand" to="/" aria-label="Etkin ana sayfa"><span className="brand-mark" aria-hidden="true"><i /><i /></span>etkin<span className="brand-period">.</span></Link><nav aria-label="Ana gezinme">{user && <NavLink to="/rezervasyonlarim">Rezervasyonlarım</NavLink>}{user?.role === 'admin' && <NavLink to="/yonetim">Yönetim</NavLink>}</nav><div className="account-nav">{loading ? <span className="muted">Yükleniyor…</span> : user ? <><NavLink className="notification-link" to="/bildirimler">Bildirimler</NavLink><NavLink to="/hesabim">Hesabım</NavLink><button className="text-button" disabled={busy} onClick={async () => { setBusy(true); setError(null); try { await api('/auth/logout', { method: 'POST' }); setUser(null); navigate('/'); } catch (err) { setError(err); } finally { setBusy(false); } }}>Çıkış</button></> : <><NavLink to="/giris">Giriş yap</NavLink><Link className="button small" to="/kayit">Kayıt ol</Link></>}</div></div></header>{error && <div className="container"><ErrorMessage error={error} /></div>}</>;
}
function ScrollReset() {
  const { pathname } = useLocation();
  React.useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}
export function App() {
  const { pathname } = useLocation();
  const home = pathname === '/';
  const detail = /^\/etkinlikler\/[^/]+$/.test(pathname);
  const wide = home || detail;
  return <><a href="#main" className="skip-link">İçeriğe geç</a><ScrollReset /><Header /><main id="main" className={home ? 'home-main' : detail ? 'event-detail-main' : 'container'}><div className={wide ? 'container' : undefined}><NotificationNotice /></div><Routes>
    <Route path="/" element={<EventList />} />
    <Route path="/etkinlikler/:id" element={<EventDetail />} />
    <Route path="/giris" element={<AuthPage />} /><Route path="/kayit" element={<AuthPage register />} />
    <Route path="/rezervasyonlarim" element={<Protected><ReservationsPage /></Protected>} />
    <Route path="/hesabim" element={<Protected><AccountPage /></Protected>} />
    <Route path="/bildirimler" element={<Protected><NotificationsPage /></Protected>} />
    <Route path="/yonetim" element={<Protected admin><AdminList /></Protected>} />
    <Route path="/yonetim/etkinlikler/yeni" element={<Protected admin><AdminEventForm /></Protected>} />
    <Route path="/yonetim/etkinlikler/:id/duzenle" element={<Protected admin><AdminEventForm /></Protected>} />
    <Route path="/yonetim/etkinlikler/:id/rezervasyonlar" element={<Protected admin><AdminReservations /></Protected>} />
    <Route path="*" element={<Empty title="Bu sayfa bulunamadı"><Link to="/">Etkinliklere dön</Link></Empty>} />
  </Routes></main><footer className="site-footer container"><Link className="brand footer-brand" to="/">etkin.</Link><span>Bir araya gelmek için.</span><span className="footer-timezone">İstanbul · UTC+03:00</span></footer></>;
}
