import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { seatsForPlan } from '../../../../shared/seating.js';
import { useAuth } from '../auth/context.jsx';

const equalSeats = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
// Owns the booking lifecycle; the component owns block navigation and accessible markup.
export function useSeatedBooking(event) {
  const { user } = useAuth();
  const navigate = useNavigate();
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
  const toggleSeat = id => { setSelected(items => items.includes(id) ? items.filter(value => value !== id) : [...items, id]); setNotice(''); };
  const release = () => act(async () => {
    await api(`/events/${event.id}/hold`, { method: 'DELETE' });
    lastHold.current = null; setSelected([]); await refresh();
  });
  return { user, selected, snapshot, error, notice, busy, hold, remainingMs, holdValid,
    allSeats, states, available, selectedSeats, lines, total, unchanged, started,
    toggleSeat, keepSeats, confirm, release, refresh };
}
