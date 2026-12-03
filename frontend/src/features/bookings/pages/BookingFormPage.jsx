import { useEffect, useMemo, useRef, useState } from 'react';
import { api, getCached } from '../../../shared/api/apiClient';
import { guestBookingApi } from '../api/guestBookingApi';
import { bookingTimes } from '../bookingTimes';
import { bookingTokenKey, localDate, money } from '../../../shared/utils/format';
import { navigate } from '../../../app/router';
import DateTimePicker from '../../../shared/components/DateTimePicker';
import { usePlayerAuth } from '../../auth/PlayerAuthContext';
import './BookingFormPage.css';

const offsetDate = (date, time) => `${date}T${time}:00+07:00`;
const weekday = date => { const day = new Date(`${date}T12:00:00`).getDay(); return day === 0 ? 7 : day; };
const hourRate = (rules, date, time) => {
  const day = weekday(date);
  return rules.find(rule => rule.dayOfWeek === day && rule.startTime <= `${time}:00` && rule.endTime > `${time}:00`
    && rule.validFrom <= date && (!rule.validTo || rule.validTo >= date))?.hourlyPrice;
};

export default function BookingFormPage({ court, initialDate, initialFrom = '17:00', initialTo = '19:00', calendar }) {
  const { user } = usePlayerAuth();
  const [date, setDate] = useState(() => initialDate ?? localDate(Date.now() + 86_400_000));
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [form, setForm] = useState({ name: user?.fullName || '', phone: user?.phone || '', email: '', note: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [priceRules, setPriceRules] = useState(() => getCached('/admin/courts/price-rules') ?? []);
  const [depositPercent, setDepositPercent] = useState(() => getCached('/booking-policies')?.['booking.deposit_percent'] ?? 30);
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
  const pending = !day || day.loading;
  const unavailable = pending || !!day.error || occupied;

  useEffect(() => {
    let active = true;
    Promise.all([
      priceRules.length ? Promise.resolve(priceRules) : cachedApi('/admin/courts/price-rules', { ttlMs: 30_000 }).catch(() => []),
      api('/admin/settings').catch(() => null),
    ]).then(([rules, policies]) => {
      if (!active) return;
      setPriceRules(rules);
      if (policies) {
        const deposit = policies.find(policy => policy.key === 'booking.deposit_percent')?.value;
        if (deposit != null) setDepositPercent(Number(deposit));
      }
    });
    return () => { active = false; };
  }, []);

  const instantQuote = useMemo(() => {
    if (!date || !from || !to) return null;
    const start = new Date(offsetDate(date, from)).getTime();
    const end = new Date(offsetDate(date, to)).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start <= Date.now() || end - start < 120 * 60 * 1000) return null;
    let total = 0;
    const rates = [];
    for (let time = bookingTimes.indexOf(from); time < bookingTimes.indexOf(to); time++) {
      const rate = hourRate(priceRules.filter(rule => rule.courtId === court.id), date, bookingTimes[time]);
      if (rate == null) return null;
      rates.push(Number(rate));
      total += Number(rate) / 2;
    }
    if (!rates.length) {
      const estimate = Number(court.startingPrice || 0);
      if (!estimate) return null;
      rates.push(estimate);
      total = estimate * ((end - start) / 3_600_000);
    }
    return { totalAmount: total, depositRequired: Math.round(total * Number(depositPercent) / 100),
      segments: rates.map(hourlyPrice => ({ hourlyPrice })) };
  }, [court.id, date, from, to, priceRules, depositPercent]);

  useEffect(() => {
    if (!date || !from || !to) {
      setQuote(null);
      setQuoteError('');
      setQuoteLoading(false);
      return undefined;
    }
    const start = new Date(offsetDate(date, from)).getTime();
    const end = new Date(offsetDate(date, to)).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || start <= Date.now() || end - start < 120 * 60 * 1000) {
      setQuote(null);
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
      if (active) setQuote(data);
    }).catch(e => {
      if (active) {
        setQuote(null);
        setQuoteError(e.message);
      }
    }).finally(() => {
      if (active) setQuoteLoading(false);
    });
    return () => { active = false; };
  }, [court.id, date, from, to]);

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
      else if (end - start < 120 * 60 * 1000) errors.to = 'Thời lượng đặt sân tối thiểu là 2 giờ.';
    }
    if (form.name.trim().length < 2) errors.name = 'Vui lòng nhập họ tên ít nhất 2 ký tự.';
    if (!/^[0-9+() .-]{9,16}$/.test(form.phone.trim())) errors.phone = 'Vui lòng nhập số điện thoại hợp lệ (9–16 ký tự).';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'Email không hợp lệ.';
    return errors;
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || unavailable) return;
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
        name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() || null, note: form.note.trim() || null }, requestKey.current);
      sessionStorage.setItem(bookingTokenKey(booking.bookingCode), booking.guestAccessToken);
      navigate(`/booking-payments/${booking.bookingCode}`);
    } catch (e) {
      if (e.status === 401) navigate('/login?next=%2Fcourts');
      else setError(e.message);
    }
    finally { setBusy(false); }
  }
  return <section className="booking-panel"><div className="panel-heading"><span className="eyebrow">ĐẶT {court.name.toUpperCase()}</span><h2 id="booking-dialog-title">Chọn lịch và điền thông tin</h2><p>Giữ sân 30 phút để thanh toán cọc. Thời lượng tối thiểu 2 giờ.</p></div>
    <form className="form-grid booking-form" onSubmit={submit} noValidate>
      <div className="schedule-fields">
        <div className="booking-date-field"><DateTimePicker id="booking-date" label="Ngày chơi" dateOnly required minDate={localDate(new Date())} value={date} invalid={!!fieldErrors.date} errorId={fieldErrors.date ? 'booking-date-error' : undefined} inputRef={node => { inputRefs.current.date = node; }} onChange={value => { setDate(value); clearErrors('date', 'from', 'to'); }}/>{fieldErrors.date && <small className="booking-field-error" id="booking-date-error">{fieldErrors.date}</small>}</div>
        <label>Bắt đầu<select required value={from} aria-invalid={!!fieldErrors.from} aria-describedby={fieldErrors.from ? 'booking-from-error' : undefined} ref={node => { inputRefs.current.from = node; }} onChange={e => { setFrom(e.target.value); clearErrors('from', 'to'); }}><option value="">Chọn giờ</option>{bookingTimes.slice(0, -4).map(time => <option key={time}>{time}</option>)}</select>{fieldErrors.from && <small className="booking-field-error" id="booking-from-error">{fieldErrors.from}</small>}</label>
        <label>Kết thúc<select required value={to} aria-invalid={!!fieldErrors.to} aria-describedby={fieldErrors.to ? 'booking-to-error' : undefined} ref={node => { inputRefs.current.to = node; }} onChange={e => { setTo(e.target.value); clearErrors('to'); }}><option value="">Chọn giờ</option>{bookingTimes.map(time => <option key={time}>{time}</option>)}</select>{fieldErrors.to && <small className="booking-field-error" id="booking-to-error">{fieldErrors.to}</small>}</label>
      </div>
      <label>Họ và tên *<input required minLength="2" value={form.name} aria-invalid={!!fieldErrors.name} aria-describedby={fieldErrors.name ? 'booking-name-error' : undefined} ref={node => { inputRefs.current.name = node; }} onChange={e => updateForm('name', e.target.value)}/>{fieldErrors.name && <small className="booking-field-error" id="booking-name-error">{fieldErrors.name}</small>}</label>
      <label>Số điện thoại *<input required pattern="[0-9+() .-]{9,16}" value={form.phone} aria-invalid={!!fieldErrors.phone} aria-describedby={fieldErrors.phone ? 'booking-phone-error' : undefined} ref={node => { inputRefs.current.phone = node; }} onChange={e => updateForm('phone', e.target.value)}/>{fieldErrors.phone && <small className="booking-field-error" id="booking-phone-error">{fieldErrors.phone}</small>}</label>
      <label>Email (không bắt buộc)<input type="email" value={form.email} aria-invalid={!!fieldErrors.email} aria-describedby={fieldErrors.email ? 'booking-email-error' : undefined} ref={node => { inputRefs.current.email = node; }} onChange={e => updateForm('email', e.target.value)}/>{fieldErrors.email && <small className="booking-field-error" id="booking-email-error">{fieldErrors.email}</small>}</label>
      <label>Ghi chú<textarea maxLength="1000" value={form.note} onChange={e => updateForm('note', e.target.value)}/></label>
      {error && <p className="inline-message error" role="alert">{error}</p>}
      {day?.error && <p role="alert">Không tải được lịch sân. <button type="button" onClick={usePageCalendar ? calendar.retry : () => setAttempt(value => value + 1)}>Thử lại</button></p>}
      {occupied && <p role="status">Sân không còn trống trong khung giờ này. Vui lòng chọn giờ khác.</p>}
      {quoteError && <p className="inline-message error" role="alert">{quoteError}</p>}
      {(instantQuote || quote) && (() => {
        const displayedQuote = quote || instantQuote;
        const rates = [...new Set((displayedQuote.segments || []).map(segment => Number(segment.hourlyPrice)))];
        const rateLabel = rates.length === 1
          ? `${money(rates[0])} / giờ`
          : rates.length > 1
            ? `${money(Math.min(...rates))} – ${money(Math.max(...rates))} / giờ`
            : `${money(court.startingPrice)} / giờ`;
        return <div className="booking-quote-summary" aria-live="polite">
          <div><span>Đơn giá khung giờ đã chọn</span><b>{rateLabel}</b></div>
          <div><span>Tổng tiền sân</span><b>{money(displayedQuote.totalAmount)}</b></div>
          <div className="booking-quote-deposit"><span>Tiền cọc thanh toán QR</span><strong>{money(displayedQuote.depositRequired)}</strong></div>
        </div>;
      })()}
      <div className="form-actions"><p>Khách đến muộn quá 30 phút sau giờ bắt đầu có thể bị ghi nhận không đến và mất cọc.</p><button className="btn primary" disabled={busy || unavailable}>{busy ? 'Đang giữ sân…' : 'Tiếp tục thanh toán cọc'}</button></div>
    </form>
  </section>;
}
