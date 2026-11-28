import React, { useEffect, useRef, useState } from 'react';

export function ErrorMessage({ error }) {
  if (!error) return null;
  return <div className="message error" role="alert"><strong>{error.message ?? error}</strong>{error.fields && <ul>{Object.entries(error.fields).map(([key, message]) => <li key={key}>{message}</li>)}</ul>}</div>;
}
export function Loading() { return <div className="loading" role="status"><span className="spinner" /> Yükleniyor…</div>; }
export function Empty({ title, children }) { return <div className="empty"><span className="empty-mark" aria-hidden="true">◇</span><h2>{title}</h2><p>{children}</p></div>; }
export function Pagination({ page, pages, onChange }) {
  if (pages < 2) return null;
  return <nav className="pagination" aria-label="Sayfalama"><button className="button secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>Önceki</button><span>{page} / {pages}</span><button className="button secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>Sonraki</button></nav>;
}
export function ConfirmDialog({ title, children, reasonRequired = false, reasonField = reasonRequired, onConfirm, onClose, label = 'Onayla' }) {
  const ref = useRef(); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState();
  const mustExplain = reasonRequired || error?.code === 'REASON_REQUIRED';
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={event => { if (busy) event.preventDefault(); else onClose(); }}>
    <form onSubmit={async event => { event.preventDefault(); setBusy(true); setError(null); try { await onConfirm(reason); onClose(); } catch (err) { setError(err); setBusy(false); } }}>
      <h2 id="dialog-title">{title}</h2><div className="muted">{children}</div>
      {(reasonField || mustExplain) && <label className="field">Gerekçe{!mustExplain && <small>Rezervasyon kaydı varsa zorunludur.</small>}<textarea required={mustExplain} minLength={1} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} placeholder="Kullanıcılara gösterilecek gerekçe" /></label>}
      <ErrorMessage error={error} /><div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Vazgeç</button><button className="button danger" disabled={busy}>{busy ? 'İşleniyor…' : label}</button></div>
    </form>
  </dialog>;
}
export function useLoad(load, dependencies = []) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ loading: true, data: null, error: null });
    load().then(data => { if (active) setState({ loading: false, data, error: null }); })
      .catch(error => { if (active) setState({ loading: false, data: null, error }); });
    return () => { active = false; };
  }, [...dependencies, revision]);
  return { ...state, reload: () => setRevision(value => value + 1) };
}
