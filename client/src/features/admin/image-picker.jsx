import React, { useRef, useState } from 'react';
import { ErrorMessage } from '../../components/common.jsx';

const MAX_BYTES = 2 * 1024 * 1024;
export function ImagePicker({ imageUrl, onChange, onProcessing }) {
  const input = useRef(); const revision = useRef(0);
  const [preview, setPreview] = useState(imageUrl ?? null);
  const [error, setError] = useState(null); const [loading, setLoading] = useState(false);
  const selectFile = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    const current = ++revision.current;
    setError(null); setLoading(true); onProcessing(true);
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_BYTES || !file.size) {
        throw new Error('JPEG, PNG veya WebP seçin. Görsel en fazla 2 MB olabilir.');
      }
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Görsel okunamadı.'));
        reader.readAsDataURL(file);
      });
      await new Promise((resolve, reject) => {
        const image = new Image(); image.onload = resolve;
        image.onerror = () => reject(new Error('Bu dosya görüntülenebilir bir görsel değil.'));
        image.src = dataUrl;
      });
      if (current !== revision.current) return;
      setPreview(dataUrl);
      onChange({ contentType: file.type, base64: dataUrl.slice(dataUrl.indexOf(',') + 1) });
    } catch (err) {
      if (current === revision.current) { setError(err); input.current.value = ''; }
    } finally {
      if (current === revision.current) { setLoading(false); onProcessing(false); }
    }
  };
  return <section className="surface form-section image-picker">
    <h2>Etkinlik görseli</h2>
    <p className="muted" id="image-help">Kartta ve etkinlik detayında gösterilir. JPEG, PNG veya WebP; en fazla 2 MB.</p>
    {preview && <img className="image-preview" src={preview} alt="Seçilen etkinlik görselinin önizlemesi" />}
    <label className="field" htmlFor="event-image">Görsel seç</label>
    <input ref={input} id="event-image" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="image-help" onChange={selectFile} />
    {loading && <p role="status">Görsel hazırlanıyor…</p>}
    {preview && <button type="button" className="button secondary image-remove" disabled={loading} onClick={() => { revision.current++; setPreview(null); setError(null); input.current.value = ''; onChange(null); }}>Görseli kaldır</button>}
    <ErrorMessage error={error} />
  </section>;
}
