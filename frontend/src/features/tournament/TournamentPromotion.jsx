import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Trophy } from 'lucide-react';
import { api, apiUrl, cachedApi, getCached } from '../../shared/api/apiClient';
import { usePlayerAuth } from '../auth/PlayerAuthContext';
import '../../app/hero-banner.css';

const paths = ['/hero/banner', '/tournament/schedule', '/tournament/registration-status'];
const categories = ['Đơn nam', 'Đơn nữ', 'Đôi nam', 'Đôi nữ', 'Đôi nam nữ'];
const localZone = 'Asia/Ho_Chi_Minh';
const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: localZone, day: '2-digit', month: '2-digit', year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  timeZone: localZone, hour: '2-digit', minute: '2-digit',
});

export default function TournamentPromotion({ compact = false }) {
  const [[banner, schedule, registration], setTournament] = useState(() => paths.map(getCached));
  const [registrationDialogOpen, setRegistrationDialogOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function refresh() {
      if (document.hidden) return;
      const results = await Promise.allSettled(paths.map(path => cachedApi(path, { force: true })));
      if (active) setTournament(results.map(result => result.status === 'fulfilled' ? result.value : null));
    }
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const registrationOpen = registration?.open === true;
  const scheduleStart = schedule?.startsOn && schedule?.startsTime
    ? `${schedule.startsOn}T${schedule.startsTime}` : '';
  const startAt = compact ? scheduleStart || banner?.eventStartAt : banner?.eventStartAt;
  const dateTime = startAt && `${startAt}+07:00`;
  const date = new Date(dateTime);
  const dateLabel = dateTime && Number.isFinite(date.getTime())
    ? `${dateFormat.format(date)} · ${timeFormat.format(date)}` : '';
  const title = banner?.title || 'Giải đấu PickleZone';
  const registrationButton = <button type="button" className="btn primary" onClick={() => setRegistrationDialogOpen(true)}>
    Đăng ký tham gia <ArrowRight size={17} aria-hidden="true"/>
  </button>;

  return <>
    {compact ? (schedule || registrationOpen) && <aside className="tournament-notice" aria-label="Thông báo giải đấu">
      <span className="tournament-notice-icon"><Trophy size={22} aria-hidden="true"/></span>
      <div className="tournament-notice-copy">
        <strong>{title}</strong>
        <p>{registrationOpen ? 'Đang mở đăng ký' : 'Đã đóng đăng ký'}{dateLabel && <> · <time dateTime={dateTime}>{dateLabel}</time></>}</p>
      </div>
      {registrationOpen && registrationButton}
    </aside> : banner && <article className="container hero-event" aria-labelledby="home-event-title">
      <div className="hero-event-info">
        <span className={registrationOpen ? 'hero-event-label is-open' : 'hero-event-label'}>
          {registrationOpen ? 'Đang mở đăng ký' : 'Giải đấu PickleZone'}
        </span>
        <h2 id="home-event-title">{title}</h2>
        {dateLabel && <time dateTime={dateTime}><CalendarDays size={18} aria-hidden="true"/> {dateLabel}</time>}
        {banner.summary && <p>{banner.summary}</p>}
        {registrationOpen && <div className="hero-event-actions">{registrationButton}</div>}
      </div>
      <div className="hero-event-image">
        <img src={apiUrl(`/hero/banner/image?v=${encodeURIComponent(banner.updatedAt)}`)} alt={`Poster giải đấu ${title}`} loading="lazy"/>
      </div>
    </article>}
    {registrationDialogOpen && <RegistrationDialog onClose={() => setRegistrationDialogOpen(false)}/>}
  </>;
}

function RegistrationDialog({ onClose }) {
  const { user } = usePlayerAuth();
  const [form, setForm] = useState(() => ({
    fullName: user?.fullName || '', phone: user?.phone || '', email: user?.email || '', category: '', note: '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(false);
  const dialog = useRef(null);

  useEffect(() => {
    const node = dialog.current;
    const previousFocus = document.activeElement;
    node.showModal();
    return () => {
      node.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  function update(event) {
    const { name, value } = event.target;
    setForm(current => ({ ...current, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await api('/tournament/registrations', { method: 'POST', body: form });
      setComplete(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="tournament-registration-dialog" aria-labelledby="tournament-registration-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <div className="tournament-registration-content">
      <div className="tournament-registration-heading">
        <div><span className="eyebrow">Giải đấu PickleZone</span><h2 id="tournament-registration-title">Đăng ký tham gia</h2></div>
        <button type="button" aria-label="Đóng biểu mẫu" onClick={onClose} disabled={saving}>×</button>
      </div>
      {complete ? <><p className="inline-message" role="status">Đăng ký thành công. Hẹn gặp bạn tại giải đấu!</p><button className="btn primary" type="button" onClick={onClose}>Hoàn tất</button></>
        : <form className="tournament-registration-form" onSubmit={submit}>
          <label>Họ và tên<input name="fullName" autoComplete="name" required maxLength="120" value={form.fullName} onChange={update}/></label>
          <label>Số điện thoại<input name="phone" autoComplete="tel" required type="tel" maxLength="16" value={form.phone} onChange={update}/></label>
          <label>Email (không bắt buộc)<input name="email" autoComplete="email" type="email" maxLength="254" value={form.email} onChange={update}/></label>
          <label>Hạng mục tham gia<select name="category" required value={form.category} onChange={update}>
            <option value="" disabled hidden>Chọn hạng mục tham gia</option>
            {categories.map(category => <option key={category} value={category}>{category}</option>)}
          </select></label>
          <label>Ghi chú<textarea name="note" rows="3" maxLength="500" value={form.note} onChange={update}/></label>
          {error && <p className="inline-message error" role="alert">{error}</p>}
          <button className="btn primary" disabled={saving}>{saving ? 'Đang gửi…' : 'Gửi đăng ký'}</button>
        </form>}
    </div>
  </dialog>;
}
