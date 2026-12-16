import { useEffect, useRef, useState } from 'react';
import { api, apiUrl } from '../../../shared/api/apiClient';
import DateTimePicker from '../../../shared/components/DateTimePicker';
import './HeroBannerEditor.css';

const empty = {
  title: '', summary: '', eventStartAt: '', visibleFrom: '', visibleUntil: '',
  enabled: true,
};
const localInput = value => value?.slice(0, 16) || '';
const visibilityMessages = {
  active: 'Đang hiển thị trên trang chủ.',
  scheduled: 'Đã lưu nhưng chưa đến thời gian bắt đầu hiển thị.',
  expired: 'Đã hết thời gian hiển thị.',
  disabled: 'Banner đang tắt. Bật banner để hiển thị trên trang chủ.',
};

export default function HeroBannerEditor({ onSessionExpired = () => {} }) {
  const [draft, setDraft] = useState(empty);
  const [saved, setSaved] = useState(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [action, setAction] = useState('');
  const fileInput = useRef(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api('/admin/hero/banner').then(data => {
      setSaved(data);
      if (data) setDraft({
        title: data.title, summary: data.summary,
        eventStartAt: localInput(data.eventStartAt),
        visibleFrom: localInput(data.visibleFrom),
        visibleUntil: localInput(data.visibleUntil),
        enabled: data.enabled,
      });
    }).catch(err => {
      if (err.status === 401) onSessionExpired();
      else setError(err.message);
    });
  }, []);

  useEffect(() => {
    if (!file) { setPreview(''); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function update(key, value) { setDraft(current => ({ ...current, [key]: value })); }

  async function submit(event) {
    event.preventDefault();
    if (action) return;
    setError(''); setMessage('');
    if (!saved && !file) { setError('Vui lòng chọn ảnh banner.'); return; }
    if (file && file.size > 5 * 1024 * 1024) { setError('Ảnh phải nhỏ hơn 5 MB.'); return; }
    if (!draft.eventStartAt || !draft.visibleFrom || !draft.visibleUntil) {
      setError('Vui lòng chọn đầy đủ ngày giờ diễn ra và thời gian hiển thị.'); return;
    }
    if (draft.visibleUntil <= draft.visibleFrom) {
      setError('Thời gian kết thúc hiển thị phải sau thời gian bắt đầu.'); return;
    }
    setAction('save');
    try {
      const body = new FormData();
      body.append('details', JSON.stringify(draft));
      if (file) body.append('image', file);
      const result = await api('/admin/hero/banner', { method: 'POST', body, form: true });
      setSaved(result);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setMessage('Đã lưu banner trang chủ.');
    } catch (err) {
      if (err.status === 401) onSessionExpired();
      else setError(err.message);
    }
    finally { setAction(''); }
  }

  async function removeBanner() {
    if (action || !saved || !window.confirm('Gỡ banner giải đấu khỏi trang chủ?')) return;
    setAction('remove'); setError(''); setMessage('');
    try {
      await api('/admin/hero/banner', { method: 'DELETE' });
      setSaved(null);
      setDraft(empty);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      setMessage('Đã gỡ banner khỏi trang chủ.');
    } catch (err) {
      if (err.status === 401) onSessionExpired();
      else setError(err.message);
    } finally { setAction(''); }
  }

  const image = preview || (saved && apiUrl(`/admin/hero/banner/image?v=${encodeURIComponent(saved.updatedAt)}`));
  return <section className="detail-card hero-banner-editor">
    <h2>Banner giải đấu trên trang chủ</h2>
    <p>Banner xuất hiện trên trang chủ trong khoảng thời gian bạn chọn. Lịch giải và đăng ký được quản lý ở phần Lịch tổ chức giải đấu.</p>
    <form onSubmit={submit} className="hero-banner-form">
      <div className="hero-banner-fields">
        <label>Tên giải đấu<input required maxLength="120" value={draft.title} onChange={e => update('title', e.target.value)} placeholder="Ví dụ: Giải PickleZone Open 2026"/></label>
        <label>Mô tả ngắn<textarea required rows="3" maxLength="300" value={draft.summary} onChange={e => update('summary', e.target.value)} placeholder="Thông tin nổi bật dành cho người xem"/></label>
        <DateTimePicker id="banner-event-start" label="Ngày giờ diễn ra" required value={draft.eventStartAt} onChange={value => update('eventStartAt', value)}/>
        <div className="hero-banner-dates">
          <DateTimePicker id="banner-visible-from" label="Hiển thị từ" required value={draft.visibleFrom} onChange={value => update('visibleFrom', value)}/>
          <DateTimePicker id="banner-visible-until" label="Hiển thị đến" required value={draft.visibleUntil} onChange={value => update('visibleUntil', value)}/>
        </div>
        <label>Ảnh giải đấu (PNG hoặc JPEG, tối đa 5 MB)<input ref={fileInput} type="file" accept="image/png,image/jpeg" onChange={e => setFile(e.target.files?.[0] || null)}/></label>
        <small>Khuyến nghị ảnh ngang khoảng 1200 × 800 px. Bản xem trước thể hiện vùng hiển thị trên trang chủ.</small>
        <label className="hero-banner-toggle"><input type="checkbox" checked={draft.enabled} onChange={e => update('enabled', e.target.checked)}/> Bật banner</label>
        {error && <p className="inline-message error" role="alert">{error}</p>}
        {message && <p className="inline-message" role="status">{message}</p>}
        <div className="button-row">
          <button className="btn primary" disabled={Boolean(action)}>{action === 'save' ? 'Đang lưu…' : 'Lưu banner'}</button>
          {saved && <button className="btn outline" type="button" disabled={Boolean(action)} onClick={removeBanner}>{action === 'remove' ? 'Đang gỡ…' : 'Gỡ banner'}</button>}
        </div>
      </div>
      <div className="hero-banner-preview">
        <b>Xem trước banner giải đấu</b>
        {saved && <div className={`hero-banner-status ${saved.visibilityStatus}`} role="status">
          {visibilityMessages[saved.visibilityStatus] || 'Chưa xác định được trạng thái banner.'}
        </div>}
        <div className="hero-banner-preview-frame">{image ? <img src={image} alt="Bản xem trước banner giải đấu"/> : <span>Chưa chọn ảnh</span>}</div>
        <strong>{draft.title || 'Tên giải đấu'}</strong>
        <span>{draft.summary || 'Mô tả ngắn của giải đấu'}</span>
      </div>
    </form>
  </section>;
}
