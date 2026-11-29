import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { money } from '../../lib/format.js';
import { seatsForPlan } from '../../../../shared/seating.js';
import { ErrorMessage, Loading } from '../../components/common.jsx';
import { useAuth } from '../auth/context.jsx';
import { BlockOverview } from './block-overview.jsx';

const equalSeats = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
export function SeatedBooking({ event }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [blockId, setBlockId] = useState(event.seatingPlan.blocks[0].id);
  const [selected, setSelected] = useState([]);
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const initialized = useRef(false);
  const lastHold = useRef(null);
  const key = useRef(crypto.randomUUID());
  const alive = useRef(true);
  const refreshSequence = useRef(0);
  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current;
    try {
      const data = await api(`/events/${event.id}/seats`);
      if (!alive.current || sequence !== refreshSequence.current) return;
      setOffset(new Date(data.serverNow).getTime() - Date.now());
      setSnapshot(data); setError(null);
      if (!initialized.current) {
        initialized.current = true;
        if (data.hold) setSelected(data.hold.seatIds);
      } else if (lastHold.current && !data.hold) {
        setSelected([]);
        setNotice('Koltuk tutma kapandı veya süresi doldu. Kesinleştirdiysen rezervasyonlarını kontrol edebilirsin.');
      }
      lastHold.current = data.hold?.id ?? null;
    } catch (err) { if (alive.current && sequence === refreshSequence.current) setError(err); }
  }, [event.id]);
  useEffect(() => {
    alive.current = true;
    refresh();
    const timer = setInterval(refresh, 10000);
    const focus = () => refresh();
    window.addEventListener('focus', focus);
    return () => { alive.current = false; clearInterval(timer); window.removeEventListener('focus', focus); };
  }, [refresh]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const hold = snapshot?.hold;
  const remainingMs = hold ? Math.max(0, new Date(hold.expiresAt).getTime() - now - offset) : 0;
  const holdValid = Boolean(hold && remainingMs > 0);
  const expiredRefresh = useRef(null);
  useEffect(() => {
    if (hold && !holdValid && expiredRefresh.current !== hold.id) {
      expiredRefresh.current = hold.id;
      refresh();
    }
  }, [hold?.id, holdValid, refresh]);
  const allSeats = seatsForPlan(event.seatingPlan);
  const states = new Map((snapshot?.seats ?? []).map(seat => [seat.id, seat.status]));
  const block = event.seatingPlan.blocks.find(b => b.id === blockId);
  const ticket = event.ticketTypes.find(t => t.blockId === blockId);
  const available = Object.fromEntries(event.seatingPlan.blocks.map(b => [b.id,
    allSeats.filter(s => s.blockId === b.id && !['held', 'reserved'].includes(states.get(s.id))).length]));
  const selectedSeats = allSeats.filter(s => selected.includes(s.id));
  const lines = event.ticketTypes.map(t => ({ ...t, quantity: selectedSeats.filter(s => s.blockId === t.blockId).length })).filter(t => t.quantity);
  const total = lines.reduce((sum, line) => sum + line.quantity * line.priceMinor, 0);
  const unchanged = holdValid && equalSeats(hold.seatIds, selected);
  const started = new Date(event.startsAt).getTime() <= now + offset;
  const act = async operation => {
    setBusy(true); setError(null); setNotice('');
    try { await operation(); } catch (err) { setError(err); } finally { setBusy(false); }
  };
  const keepSeats = () => act(async () => {
    if (!user) { navigate('/giris', { state: { from: `/etkinlikler/${event.id}` } }); return; }
    const saved = await api(`/events/${event.id}/hold`, { method: 'PUT', body: { seatIds: selected } });
    refreshSequence.current++;
    setSnapshot(previous => ({ ...previous, hold: saved }));
    lastHold.current = saved.id; key.current = crypto.randomUUID();
    await refresh();
  });
  const confirm = () => act(async () => {
    try {
      await api('/reservations', { method: 'POST', key: key.current, body: { eventId: event.id, holdId: hold.id, holdRevision: hold.revision } });
    } catch (err) {
      if (err.code === 'HOLD_CHANGED') {
        await refresh(); setSelected([]); key.current = crypto.randomUUID();
      }
      throw err;
    }
    navigate('/rezervasyonlarim', { state: { success: 'Rezervasyonun oluşturuldu. Koltukların hazır.' } });
  });
  return <section className="seated-booking-layout" aria-label="Koltuk seçimi">
    <div className="seat-selector surface">
      <span className="eyebrow">YERİNİ SEÇ</span><h2>Bloklar ve koltuklar</h2>
      <p className="muted">Önce bir blok, ardından koltuklarını seç. Farklı bloklardan seçim yapabilirsin.</p>
      <BlockOverview plan={event.seatingPlan} tickets={event.ticketTypes} selected={blockId} onSelect={setBlockId} available={snapshot ? available : {}} />
      <div className="field"><label htmlFor="selected-block">Blok seç</label><select id="selected-block" value={blockId} onChange={e => setBlockId(e.target.value)}>{event.seatingPlan.blocks.map(b => {
        const price = event.ticketTypes.find(t => t.blockId === b.id)?.priceMinor ?? 0;
        return <option key={b.id} value={b.id}>{b.name} · {money(price)}</option>;
      })}</select></div>
      <div className="seat-section-heading"><div><h3>{block.name}</h3><p>{money(ticket.priceMinor)} / koltuk</p></div><button className="button secondary small" type="button" disabled={busy} onClick={refresh}>Müsaitliği yenile</button></div>
      {ticket.description && <p className="ticket-description">{ticket.description}</p>}
      <div className="seat-legend"><span><i className="legend-seat available" />Müsait</span><span><i className="legend-seat selected" />Seçimin</span><span><i className="legend-seat held" />Geçici tutulan</span><span><i className="legend-seat reserved" />Satılmış</span></div>
      {!snapshot && !error ? <Loading /> : <div className="seat-grid-scroll" tabIndex={0} role="region" aria-label={`${block.name} koltukları`}>
        <div className="seat-direction">{event.seatingPlan.focalLabel} YÖNÜ</div>
        {Array.from({ length: block.rows }, (_, row) => <div className="seat-row" key={row}><span className="row-number">{row + 1}</span>
          {allSeats.filter(s => s.blockId === blockId && s.row === row + 1).map(seat => {
            const state = states.get(seat.id); const checked = selected.includes(seat.id);
            const blocked = state === 'held' || state === 'reserved';
            const status = blocked ? state === 'held' ? 'geçici tutulan' : 'satılmış' : checked ? 'seçili' : state === 'mine' ? 'sende tutuluyor' : 'müsait';
            return <button key={seat.id} type="button" className={`seat-button ${blocked ? state : checked ? 'selected' : state === 'mine' ? 'mine' : 'available'}`}
              disabled={busy || blocked || started} aria-pressed={checked} aria-label={`${block.name}, sıra ${seat.row}, koltuk ${seat.number}, ${status}`}
              onClick={() => { setSelected(items => items.includes(seat.id) ? items.filter(id => id !== seat.id) : [...items, seat.id]); setNotice(''); }}>
              {blocked ? <span aria-hidden="true">×</span> : seat.number}
            </button>;
          })}
        </div>)}
      </div>}
      <p className="booking-note">Geniş bloklarda koltukları yana kaydırabilirsin. Müsaitlik düzenli yenilenir; seçimi tutana kadar koltuklar ayrılmaz.</p>
    </div>
    <aside className="booking-panel surface seat-summary">
      <span className="eyebrow">REZERVASYON ÖZETİ</span><h2>Seçtiğin koltuklar</h2>
      {holdValid && <div className="hold-timer" role="timer" aria-label="Koltuk tutma kalan süre"><span>Koltukların sende tutuluyor</span><strong>{Math.floor(remainingMs / 60000)}:{String(Math.floor(remainingMs / 1000) % 60).padStart(2, '0')}</strong><small>Sayfayı yenilemek süreyi uzatmaz.</small></div>}
      {notice && <p className="message" role="status">{notice}</p>}
      {selectedSeats.length ? <>
        <ul className="selected-seat-list">{selectedSeats.map(seat => <li key={seat.id}>{seat.blockName} · Sıra {seat.row} · Koltuk {seat.number}</li>)}</ul>
        <div className="price-lines">{lines.map(line => <div key={line.id}><span>{line.name} × {line.quantity}</span><strong>{money(line.quantity * line.priceMinor)}</strong></div>)}</div>
      </> : <p className="muted">Blok planından koltuklarını seç.</p>}
      <div className="booking-total"><span>{selected.length} bilet · Toplam</span><strong>{money(unchanged ? hold.totalMinor : total)}</strong></div>
      <ErrorMessage error={error} />
      {!unchanged && <button className="button full" disabled={busy || !selected.length || started || !snapshot} onClick={keepSeats}>{busy ? 'İşleniyor…' : !user ? 'Giriş yap ve koltukları tut' : holdValid ? 'Seçimi güncelle' : 'Koltukları 5 dakika tut'}</button>}
      {unchanged && <button className="button full" disabled={busy || started} onClick={confirm}>{busy ? 'Kesinleştiriliyor…' : 'Rezervasyonu tamamla'}</button>}
      {holdValid && <button className="button secondary full release-hold" disabled={busy} onClick={() => act(async () => {
        await api(`/events/${event.id}/hold`, { method: 'DELETE' });
        lastHold.current = null; setSelected([]); await refresh();
      })}>Tutulan koltukları bırak</button>}
      {holdValid && !unchanged && <p className="booking-note">Seçimin değişti. Kesinleştirmeden önce güncelle; mevcut tutma süresi uzamaz.</p>}
      <p className="booking-note">Etkinlik başlayana kadar rezervasyonunu iptal edebilirsin. Tutarın iade edileceği hesabına bildirilir.</p>
    </aside>
  </section>;
}
