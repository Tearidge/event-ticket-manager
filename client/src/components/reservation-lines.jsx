import React from 'react';
import { money } from '../lib/format.js';

export function ReservationLines({ reservation }) {
  if (!reservation.lineItems?.length) return null;
  return <div className="reservation-lines">
    {reservation.lineItems.map((line, index) => <div key={index}>
      <strong>{line.name} · {line.quantity} bilet · {money(line.totalMinor)}</strong>
      {line.description && <p>{line.description}</p>}
    </div>)}
    {reservation.seats?.length > 0 && <ul className="reserved-seat-list" aria-label="Rezerve koltuklar">
      {reservation.seats.map(seat => <li key={seat.id}>{seat.blockName} · Sıra {seat.row} · Koltuk {seat.number}</li>)}
    </ul>}
  </div>;
}
