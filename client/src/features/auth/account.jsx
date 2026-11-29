import React, { useState } from 'react';
import { api } from '../../lib/api.js';
import { ErrorMessage } from '../../components/common.jsx';
import { useAuth } from './context.jsx';

export function AccountPage() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [emailPassword, setEmailPassword] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState(null);
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const emailChanged = email.trim().toLowerCase() !== user.email;
  return <>
    <header className="page-heading"><span className="eyebrow">HESAP AYARLARI</span><h1>Hesabım</h1><p className="muted">Bilgilerini ve şifreni yönet.</p></header>
    <div className="account-settings">
      <section className="surface form-section" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profil bilgileri</h2>
        <form onSubmit={async event => {
          event.preventDefault(); setProfileBusy(true); setProfileError(null); setProfileSuccess('');
          try {
            const data = await api('/auth/profile', { method: 'PATCH', body: { name, email, ...(emailChanged ? { currentPassword: emailPassword } : {}) } });
            setUser(data.user); setName(data.user.name); setEmail(data.user.email); setEmailPassword('');
            setProfileSuccess(emailChanged ? 'E-posta güncellendi. Diğer oturumlar kapatıldı.' : 'Profil bilgilerin güncellendi.');
          } catch (err) { setProfileError(err); } finally { setProfileBusy(false); }
        }}>
          <label className="field" htmlFor="account-name">Ad soyad</label>
          <input id="account-name" autoComplete="name" minLength={2} maxLength={80} value={name} onChange={event => setName(event.target.value)} required />
          <label className="field account-field" htmlFor="account-email">E-posta</label>
          <input id="account-email" type="email" autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} required />
          {emailChanged && <>
            <label className="field account-field" htmlFor="email-password">E-posta değişikliği için mevcut şifre</label>
            <input id="email-password" type="password" autoComplete="current-password" maxLength={128} value={emailPassword} onChange={event => setEmailPassword(event.target.value)} required />
            <p className="booking-note">E-posta değişince diğer oturumların kapanır. Bu oturum açık kalır.</p>
          </>}
          <ErrorMessage error={profileError} />
          {profileSuccess && <p className="message success" role="status">{profileSuccess}</p>}
          <button className="button account-save" disabled={profileBusy || passwordBusy}>{profileBusy ? 'Kaydediliyor…' : 'Bilgileri kaydet'}</button>
        </form>
      </section>
      <section className="surface form-section" aria-labelledby="password-heading">
        <h2 id="password-heading">Şifre değiştir</h2>
        <p className="muted">Şifreni değiştirince diğer oturumların kapanır. Bu oturum açık kalır.</p>
        <form onSubmit={async event => {
          event.preventDefault(); setPasswordError(null); setPasswordSuccess('');
          if (newPassword !== confirmPassword) { setPasswordError(new Error('Yeni şifre ve tekrarı eşleşmiyor.')); return; }
          setPasswordBusy(true);
          try {
            const data = await api('/auth/password', { method: 'PATCH', body: { currentPassword, newPassword, confirmPassword } });
            setUser(data.user); setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
            setPasswordSuccess('Şifren güncellendi. Diğer oturumlar kapatıldı.');
          } catch (err) { setPasswordError(err); } finally { setPasswordBusy(false); }
        }}>
          <label className="field" htmlFor="account-current-password">Mevcut şifre</label>
          <input id="account-current-password" type="password" autoComplete="current-password" maxLength={128} value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} required />
          <label className="field account-field" htmlFor="account-new-password">Yeni şifre</label>
          <input id="account-new-password" type="password" autoComplete="new-password" minLength={10} maxLength={128} aria-describedby="new-password-help" value={newPassword} onChange={event => setNewPassword(event.target.value)} required />
          <small id="new-password-help" className="muted">10–128 karakter.</small>
          <label className="field account-field" htmlFor="account-confirm-password">Yeni şifre tekrarı</label>
          <input id="account-confirm-password" type="password" autoComplete="new-password" minLength={10} maxLength={128} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required />
          <ErrorMessage error={passwordError} />
          {passwordSuccess && <p className="message success" role="status">{passwordSuccess}</p>}
          <button className="button account-save" disabled={passwordBusy || profileBusy}>{passwordBusy ? 'Değiştiriliyor…' : 'Şifreyi değiştir'}</button>
        </form>
      </section>
    </div>
  </>;
}
