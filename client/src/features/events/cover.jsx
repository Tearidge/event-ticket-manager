import React, { useEffect, useState } from 'react';
const variants = { Müzik: 'music', Teknoloji: 'tech', Sanat: 'art', Sahne: 'stage', Atölye: 'workshop', Spor: 'sports' };
export function EventCover({ category, imageUrl, title = '', large = false }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [imageUrl]);
  if (imageUrl && !failed) return <div className={`event-cover has-image ${large ? 'cover-large' : ''}`}><img src={imageUrl} alt={`${title} etkinlik görseli`} loading={large ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} /></div>;
  return <div className={`event-cover ${variants[category] ?? 'tech'} ${large ? 'cover-large' : ''}`} aria-hidden="true">
    <svg viewBox="0 0 400 200" fill="none" preserveAspectRatio="xMidYMid slice">
      {category === 'Müzik' ? <g stroke="currentColor" strokeWidth="3">{Array.from({ length: 12 }, (_, i) => <ellipse key={i} cx="225" cy="100" rx={25 + i * 10} ry={25 + i * 5} transform={`rotate(${i * 8} 225 100)`} />)}</g> :
      category === 'Teknoloji' ? <g stroke="currentColor" strokeWidth="1.5">{Array.from({ length: 9 }, (_, i) => <path key={i} d={`M ${50 + i * 30} -20 L ${240 + i * 30} 220 M -20 ${i * 30} L 420 ${i * 30 - 100}`} />)}<circle cx="230" cy="95" r="47" fill="currentColor" fillOpacity=".2" /><circle cx="230" cy="95" r="28" /></g> :
      category === 'Sanat' ? <g fill="currentColor"><rect x="200" y="20" width="110" height="150" rx="55" transform="rotate(28 250 100)" /><circle cx="150" cy="110" r="58" fillOpacity=".3" /><circle cx="275" cy="130" r="40" fillOpacity=".5" /></g> :
      category === 'Sahne' ? <g stroke="currentColor" strokeWidth="3">{Array.from({ length: 7 }, (_, i) => <path key={i} d={`M ${100 + i * 17} 210 V 100 a ${95 - i * 12} ${95 - i * 12} 0 0 1 ${190 - i * 24} 0 V 210`} />)}</g> :
      category === 'Spor' ? <g stroke="currentColor" strokeWidth="3"><rect x="110" y="25" width="210" height="150" rx="5" /><path d="M215 25v150M110 65h35v70h-35M320 65h-35v70h35" /><circle cx="215" cy="100" r="30" /></g> :
      <g fill="currentColor"><path d="M170 45h90l-8 30 30 25-15 55c-7 22-100 22-107 0l-15-55 30-25z" /><ellipse cx="215" cy="45" rx="45" ry="10" fillOpacity=".4" /><circle cx="110" cy="60" r="20" fillOpacity=".3" /></g>}
    </svg><span className="cover-caption">{category}</span>
  </div>;
}
