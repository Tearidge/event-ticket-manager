import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from './context.jsx';
import { ErrorMessage } from '../../components/common.jsx';

export function AuthPage({ register = false }) {
  const { user, setUser } = useAuth(); const navigate = useNavigate(); const location = useLocation();
  const [busy, setBusy] = useState(false); const [error, setError] = useState(null);
  const from = location.state?.from;
  const destination = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';
  if (user) return <Navigate to={destination} replace />;
  return <div className="auth-layout"><div className="auth-aside"><span className="eyebrow">BİR SONRAKİ BULUŞMA</span><h1>Güzel anlar,<br />bir biletle başlar.</h1><p>İlgi duyduğun etkinlikleri keşfet.<br />Kendine takviminde bir yer aç.</p><div className="auth-art" aria-hidden="true"><span /><span /><span /></div></div>
    <section className="auth-form surface"><span className="eyebrow">ETKİN’E HOŞ GELDİN</span><h2>{register ? 'Hesabını oluştur' : 'Tekrar merhaba'}</h2><p className="muted">{register ? 'Keşfetmeye ve rezervasyon yapmaya başla.' : 'Rezervasyonlarına kaldığın yerden devam et.'}</p>
      <form onSubmit={async event => { event.preventDefault(); setBusy(true); setError(null); const values = Object.fromEntries(new FormData(event.currentTarget)); try { const data = await api(`/auth/${register ? 'register' : 'login'}`, { method: 'POST', body: values }); setUser(data.user); navigate(destination, { replace: true }); } catch (err) { setError(err); } finally { setBusy(false); } }}>
        {register && <label className="field">Ad soyad<input name="name" autoComplete="name" minLength={2} maxLength={80} required /></label>}
        <label className="field">E-posta<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
        <label className="field">Parola<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={10} maxLength={128} required />{register && <small>En az 10 karakter.</small>}</label>
        <ErrorMessage error={error} /><button className="button full" disabled={busy}>{busy ? 'İşleniyor…' : register ? 'Hesap oluştur' : 'Giriş yap'}</button>
      </form><p className="auth-switch">{register ? 'Hesabın var mı?' : 'Henüz hesabın yok mu?'} <Link to={register ? '/giris' : '/kayit'} state={location.state}>{register ? 'Giriş yap' : 'Kayıt ol'}</Link></p>
    </section></div>;
}
