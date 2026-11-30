import React, { useState } from 'react';
import { money } from '../../lib/format.js';
import { ErrorMessage, Loading } from '../../components/common.jsx';
import { BlockOverview } from './block-overview.jsx';
import { useSeatedBooking } from './use-seated-booking.js';

export function SeatedBooking({ event }) {
  const [blockId, setBlockId] = useState(event.seatingPlan.blocks[0].id);
  const { user, selected, snapshot, error, notice, busy, hold, remainingMs, holdValid,
    allSeats, states, available, selectedSeats, lines, total, unchanged, started,
    toggleSeat, keepSeats, confirm, release, refresh } = useSeatedBooking(event);
  const block = event.seatingPlan.blocks.find(b => b.id === blockId);
  const ticket = event.ticketTypes.find(t => t.blockId === blockId);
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
              onClick={() => toggleSeat(seat.id)}>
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
      {holdValid && <button className="button secondary full release-hold" disabled={busy} onClick={release}>Tutulan koltukları bırak</button>}
      {holdValid && !unchanged && <p className="booking-note">Seçimin değişti. Kesinleştirmeden önce güncelle; mevcut tutma süresi uzamaz.</p>}
      <p className="booking-note">Etkinlik başlayana kadar rezervasyonunu iptal edebilirsin. Tutarın iade edileceği hesabına bildirilir.</p>
    </aside>
  </section>;
}
