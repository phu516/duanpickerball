import { Coffee, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { guestBookingApi } from '../api/guestBookingApi';
import { bookingCheckout } from '../../payments/bookingCheckout';
import { bookingTimes } from '../bookingTimes';
import { courtQuote, rateLabel } from '../courtPricing';
import { defaultBookingSelection } from '../defaultBookingSelection';
import { bookingTokenKey, money } from '../../../shared/utils/format';
import { navigate } from '../../../app/router';
import DateTimePicker from '../../../shared/components/DateTimePicker';
import CourtAddonsModal from '../components/CourtAddonsModal';
import { usePlayerAuth } from '../../auth/PlayerAuthContext';
import './BookingFormPage.css';

const offsetDate = (date, time) => `${date}T${time}:00+07:00`;

export default function BookingFormPage({ court, initialDate, initialFrom, initialTo, calendar }) {
  const { user, invalidateSession } = usePlayerAuth();
  const [defaultSelection] = useState(() => defaultBookingSelection(Date.now(), initialDate));
  const [date, setDate] = useState(() => initialDate ?? defaultSelection.date);
  const [from, setFrom] = useState(initialFrom ?? defaultSelection.from);
  const [to, setTo] = useState(initialTo ?? defaultSelection.to);
  const [form, setForm] = useState({ name: user?.fullName || '', phone: user?.phone || '', email: user?.email || '', note: '' });
  const [addons, setAddons] = useState([]);
  const [addonsOpen, setAddonsOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [quoteResult, setQuoteResult] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const inputRefs = useRef({});
  const requestKey = useRef(crypto.randomUUID());

  const [otherDay, setOtherDay] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const usePageCalendar = calendar?.date === date;
  useEffect(() => {
    if (usePageCalendar || !date) return;
    let active = true;
    guestBookingApi.availability(date, court.id).then(slots => {
      if (active) setOtherDay({ date, slots, attempt });
    }).catch(e => {
      if (active) setOtherDay({ date, error: e.message, attempt });
    });
    return () => { active = false; };
  }, [date, court.id, usePageCalendar, attempt]);

  const day = usePageCalendar ? calendar : otherDay?.date === date && otherDay.attempt === attempt ? otherDay : null;
  const occupied = day?.slots?.some(slot => slot.courtId === court.id &&
    Date.parse(slot.startAt) < Date.parse(offsetDate(date, to)) &&
    Date.parse(slot.endAt) > Date.parse(offsetDate(date, from)));

  const instantQuote = useMemo(() => {
    if (!date || !from || !to) return null;
    const start = new Date(offsetDate(date, from)).getTime();
    const end = new Date(offsetDate(date, to)).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start <= Date.now() || end - start < 60 * 60 * 1000) return null;
    return courtQuote(court, date, from, to);
  }, [court, date, from, to]);

  // Refresh an open form when the selected slot's price changes, not on every court refresh.
  const quoteKey = JSON.stringify([court.id, date, from, to, instantQuote]);
  const quote = quoteResult?.key === quoteKey ? quoteResult.data : null;
  useEffect(() => {
    if (!date || !from || !to) {
      setQuoteResult(null);
      setQuoteError('');
      setQuoteLoading(false);
      return undefined;
    }
    const start = new Date(offsetDate(date, from)).getTime();
    const end = new Date(offsetDate(date, to)).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start <= Date.now() || end - start < 60 * 60 * 1000) {
      setQuoteResult(null);
      setQuoteError('');
      setQuoteLoading(false);
      return undefined;
    }
    let active = true;
    setQuoteLoading(true);
    setQuoteError('');
    guestBookingApi.quote({
      courtId: court.id,
      startAt: offsetDate(date, from),
      endAt: offsetDate(date, to),
    }).then(data => {
      if (active) setQuoteResult({ key: quoteKey, data });
    }).catch(e => {
      if (active) {
        setQuoteResult(null);
        setQuoteError(e.message);
      }
    }).finally(() => {
      if (active) setQuoteLoading(false);
    });
    return () => { active = false; };
  }, [court.id, date, from, to, quoteKey]);

  function clearErrors(...fields) {
    setFieldErrors(current => {
      const next = { ...current };
      fields.forEach(field => delete next[field]);
      return next;
    });
    setError('');
  }

  function updateForm(field, value) {
    setForm(current => ({ ...current, [field]: value }));
    clearErrors(field);
  }

  function changeDate(value) {
    const selection = defaultBookingSelection(Date.now(), value);
    setDate(selection.date);
    setFrom(selection.from);
    setTo(selection.to);
    clearErrors('date', 'from', 'to');
  }

  const hasProfileContact = Boolean(user?.fullName?.trim() && /^[0-9+() .-]{9,16}$/.test((user?.phone || '').trim()));
  const contactName = (hasProfileContact ? user.fullName : form.name).trim();
  const contactPhone = (hasProfileContact ? user.phone : form.phone).trim();
  const contactEmail = (hasProfileContact ? (user?.email || '') : form.email).trim();
  const addonsCount = addons.reduce((sum, item) => sum + item.quantity, 0);
  const purchaseAddons = addons.filter(item => item.kind !== 'LOAN');
  const loanAddons = addons.filter(item => item.kind === 'LOAN');
  const addonsTotal = purchaseAddons.reduce((sum, item) => sum + item.lineTotal, 0);

  function validate() {
    const errors = {};
    if (!date) errors.date = 'Vui lòng chọn ngày chơi.';
    if (!from) errors.from = 'Vui lòng chọn giờ bắt đầu.';
    if (!to) errors.to = 'Vui lòng chọn giờ kết thúc.';
    if (date && from && to) {
      const start = new Date(offsetDate(date, from)).getTime();
      const end = new Date(offsetDate(date, to)).getTime();
      if (!Number.isFinite(start) || !Number.isFinite(end)) errors.date = 'Ngày hoặc giờ chơi không hợp lệ.';
      else if (start <= Date.now()) errors.from = 'Giờ bắt đầu phải ở tương lai.';
      else if (end - start < 60 * 60 * 1000) errors.to = 'Thời lượng đặt sân tối thiểu là 1 giờ.';
    }
    if (!hasProfileContact) {
      if (contactName.length < 2) errors.name = 'Vui lòng nhập họ tên ít nhất 2 ký tự.';
      if (!/^[0-9+() .-]{9,16}$/.test(contactPhone)) errors.phone = 'Vui lòng nhập số điện thoại hợp lệ (9–16 ký tự).';
      if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) errors.email = 'Email không hợp lệ.';
    }
    return errors;
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || occupied) return;
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      setError('Vui lòng kiểm tra các trường được đánh dấu.');
      inputRefs.current[Object.keys(errors)[0]]?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const booking = await guestBookingApi.create({ courtId: court.id,
        startAt: offsetDate(date, from), endAt: offsetDate(date, to),
        name: contactName, phone: contactPhone, email: contactEmail || null, note: form.note.trim() || null,
        items: addons.map(item => ({ variantId: item.variantId || null, loanAccessoryId: item.loanAccessoryId || null, quantity: item.quantity, kind: item.kind })) }, requestKey.current);
      sessionStorage.setItem(bookingTokenKey(booking.bookingCode), booking.guestAccessToken);
      bookingCheckout.remember(booking, booking.guestAccessToken);
      navigate(`/booking-payments/${booking.bookingCode}`);
    } catch (e) {
      if (e.status === 401 || (e.status === 403 && e.code === 'ACCESS_DENIED')) {
        invalidateSession?.();
        navigate('/login?next=%2Fcourts&reason=player-session');
      }
      else setError(e.message);
    }
    finally { setBusy(false); }
  }
  return <section className="booking-panel"><div className="panel-heading"><span className="eyebrow">ĐẶT {court.name.toUpperCase()}</span><h2 id="booking-dialog-title">Chọn lịch và điền thông tin</h2><p>Giữ sân 30 phút để thanh toán cọc. Thời lượng tối thiểu 1 giờ.</p></div>
    <form className="form-grid booking-form" onSubmit={submit} noValidate>
      <div className="schedule-fields">
        <div className="booking-date-field"><DateTimePicker id="booking-date" label="Ngày chơi" dateOnly required minDate={defaultBookingSelection().date} value={date} invalid={!!fieldErrors.date} errorId={fieldErrors.date ? 'booking-date-error' : undefined} inputRef={node => { inputRefs.current.date = node; }} onChange={changeDate}/>{fieldErrors.date && <small className="booking-field-error" id="booking-date-error">{fieldErrors.date}</small>}</div>
        <label>Bắt đầu<select required value={from} aria-invalid={!!fieldErrors.from} aria-describedby={fieldErrors.from ? 'booking-from-error' : undefined} ref={node => { inputRefs.current.from = node; }} onChange={e => { setFrom(e.target.value); const earliestEnd = bookingTimes[bookingTimes.indexOf(e.target.value) + 2]; if (to < earliestEnd) setTo(earliestEnd); clearErrors('from', 'to'); }}><option value="">Chọn giờ</option>{bookingTimes.slice(0, -2).map(time => <option key={time} disabled={Date.parse(`${date}T${time}:00+07:00`) <= Date.now()}>{time}</option>)}</select>{fieldErrors.from && <small className="booking-field-error" id="booking-from-error">{fieldErrors.from}</small>}</label>
        <label>Kết thúc<select required value={to} aria-invalid={!!fieldErrors.to} aria-describedby={fieldErrors.to ? 'booking-to-error' : undefined} ref={node => { inputRefs.current.to = node; }} onChange={e => { setTo(e.target.value); clearErrors('to'); }}><option value="">Chọn giờ</option>{bookingTimes.slice(bookingTimes.indexOf(from) + 2).map(time => <option key={time}>{time}</option>)}</select>{fieldErrors.to && <small className="booking-field-error" id="booking-to-error">{fieldErrors.to}</small>}</label>
      </div>
      {!hasProfileContact && <>
        <label>Họ và tên *<input required minLength="2" value={form.name} aria-invalid={!!fieldErrors.name} aria-describedby={fieldErrors.name ? 'booking-name-error' : undefined} ref={node => { inputRefs.current.name = node; }} onChange={e => updateForm('name', e.target.value)}/>{fieldErrors.name && <small className="booking-field-error" id="booking-name-error">{fieldErrors.name}</small>}</label>
        <label>Số điện thoại *<input required pattern="[0-9+() .-]{9,16}" value={form.phone} aria-invalid={!!fieldErrors.phone} aria-describedby={fieldErrors.phone ? 'booking-phone-error' : undefined} ref={node => { inputRefs.current.phone = node; }} onChange={e => updateForm('phone', e.target.value)}/>{fieldErrors.phone && <small className="booking-field-error" id="booking-phone-error">{fieldErrors.phone}</small>}</label>
        <label>Email (không bắt buộc)<input type="email" value={form.email} aria-invalid={!!fieldErrors.email} aria-describedby={fieldErrors.email ? 'booking-email-error' : undefined} ref={node => { inputRefs.current.email = node; }} onChange={e => updateForm('email', e.target.value)}/>{fieldErrors.email && <small className="booking-field-error" id="booking-email-error">{fieldErrors.email}</small>}</label>
      </>}
      <div className="booking-addons-field">
        <span className="booking-addons-label">Thức uống &amp; Mượn vợt, bóng tại sân</span>
        <button type="button" className={`booking-addons-trigger${addonsCount > 0 ? ' has-items' : ''}`} onClick={() => setAddonsOpen(true)}>
          <span className="booking-addons-icon"><Coffee size={19}/></span>
          <span className="booking-addons-copy">
            <b>{addonsCount > 0 ? `Đã chọn ${addonsCount} món${addonsTotal > 0 ? ` (${money(addonsTotal)})` : ' (Mượn miễn phí)'}` : 'Chọn thức uống / mượn vợt, bóng'}</b>
            <small>{addonsCount > 0 ? addons.map(i => `${i.kind === 'LOAN' ? '[Mượn] ' : ''}${i.productName} × ${i.quantity}`).join(', ') : 'Nước uống cộng bill · Vợt & bóng cho mượn miễn phí'}</small>
          </span>
          <span className="booking-addons-action"><Plus size={16}/> {addonsCount > 0 ? 'Sửa' : 'Chọn'}</span>
        </button>
      </div>
      <label className="booking-note-field">Ghi chú<textarea maxLength="1000" value={form.note} placeholder="Ví dụ: cần mượn thêm vợt, yêu cầu nước lạnh…" onChange={e => updateForm('note', e.target.value)}/></label>
      {error && <p className="inline-message error" role="alert">{error}</p>}
      {day?.error && <p role="alert">Không tải được lịch sân. <button type="button" onClick={usePageCalendar ? calendar.retry : () => setAttempt(value => value + 1)}>Thử lại</button></p>}
      {occupied && <p role="status">Sân không còn trống trong khung giờ này. Vui lòng chọn giờ khác.</p>}
      {quoteError && <p className="inline-message error" role="alert">{quoteError}</p>}
      {!quote && !instantQuote && <p className="booking-quote-note" role="status">{quoteLoading ? 'Đang lấy giá cho khung giờ đã chọn…' : 'Chưa có giá hợp lệ cho khung giờ đã chọn.'}</p>}
      {(instantQuote || quote) && (() => {
        const displayedQuote = quote || instantQuote;
        return <div className="booking-quote-summary" aria-live="polite">
          <div><span>Đơn giá khung giờ đã chọn</span><b>{rateLabel(displayedQuote, money)}</b></div>
          <div><span>Tiền sân</span><b>{money(displayedQuote.totalAmount)}</b></div>
          {purchaseAddons.length > 0 && <div><span>Thức uống ({purchaseAddons.reduce((s, i) => s + i.quantity, 0)} món)</span><b>{money(addonsTotal)}</b></div>}
          {loanAddons.length > 0 && <div><span>Mượn vợt &amp; bóng ({loanAddons.map(i => `${i.productName} × ${i.quantity}`).join(', ')})</span><b>Miễn phí (0 ₫)</b></div>}
          {addonsTotal > 0 && <div><span>Tổng bill (trả phần còn lại khi trả sân)</span><b>{money(Number(displayedQuote.totalAmount) + addonsTotal)}</b></div>}
          <div className="booking-quote-deposit"><span>Tiền cọc thanh toán QR</span><strong>{money(displayedQuote.depositRequired)}</strong></div>
        </div>;
      })()}
      <div className="form-actions"><p>Khách đến muộn quá 30 phút sau giờ bắt đầu có thể bị ghi nhận không đến và mất cọc.</p><button className="btn primary" disabled={busy || occupied}>{busy ? 'Đang xác nhận và giữ sân…' : 'Tiếp tục thanh toán cọc'}</button></div>
    </form>
    <CourtAddonsModal isOpen={addonsOpen} initialSelected={addons} confirmLabel="Xác nhận chọn món" onClose={() => setAddonsOpen(false)} onConfirm={items => { setAddons(items); setAddonsOpen(false); requestKey.current = crypto.randomUUID(); }}/>
  </section>;
}
