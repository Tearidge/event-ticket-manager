import React from 'react';
import { money } from '../../lib/format.js';

export function BlockOverview({ plan, tickets = [], selected, onSelect, available = {} }) {
  const minX = Math.min(...plan.blocks.map(b => b.x));
  const maxX = Math.max(...plan.blocks.map(b => b.x));
  const maxY = Math.max(...plan.blocks.map(b => b.y));
  const width = (maxX - minX + 1) * 150 + 20;
  const height = (maxY + 1) * 100 + 105;
  const arena = plan.kind === 'arena';
  return <svg className="block-overview" viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`${plan.name} blok planı`}>
    <rect className="focal-area" x={arena ? width / 2 - 120 : 20} y={arena ? height / 2 - 35 : 12} width={arena ? 240 : width - 40} height={arena ? 110 : 48} rx="12" />
    <text className="focal-label" textAnchor="middle" x={width / 2} y={arena ? height / 2 + 23 : 42}>{plan.focalLabel}</text>
    {plan.blocks.map(block => {
      const ticket = tickets.find(t => t.blockId === block.id);
      const x = (block.x - minX) * 150 + 12;
      const y = block.y * 100 + 85;
      const label = `${block.name}${ticket ? `, ${money(ticket.priceMinor)}` : ''}${available[block.id] !== undefined ? `, ${available[block.id]} müsait koltuk` : ''}`;
      return <g key={block.id} className={`plan-block ${selected === block.id ? 'chosen' : ''} ${onSelect ? 'interactive' : ''}`} transform={`translate(${x} ${y})`}
        role={onSelect ? 'button' : undefined} tabIndex={onSelect ? 0 : undefined} aria-label={label} aria-pressed={onSelect ? selected === block.id : undefined}
        onClick={() => onSelect?.(block.id)} onKeyDown={e => { if (onSelect && ['Enter', ' '].includes(e.key)) { e.preventDefault(); onSelect(block.id); } }}>
        <rect width="136" height="78" rx="9" /><text x="68" y="28" textAnchor="middle">{block.name}</text>
        <text className="block-price" x="68" y="51" textAnchor="middle">{ticket ? money(ticket.priceMinor) : `${block.rows * block.seatsPerRow} koltuk`}</text>
        {available[block.id] !== undefined && <text className="block-available" x="68" y="68" textAnchor="middle">{available[block.id]} müsait</text>}
      </g>;
    })}
  </svg>;
}
