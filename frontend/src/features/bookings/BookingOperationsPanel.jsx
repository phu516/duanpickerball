import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../shared/api/apiClient';
import { localTime, money } from '../../shared/utils/format';
import { bookingGroups, bookingStatusLabel, lifecycleClock, needsLifecycleReason, bookingStartTime, reschedulePreview } from './bookingLifecycle';
import { bookingActions } from './bookingActions';
import { matchesRecordSearch } from '../../shared/utils/recordSearch';
import './BookingOperationsPanel.css';

const actionLabels = { details: 'Chi tiết phiếu', cancel: 'Hủy phiếu đặt sân', reschedule: 'Đổi giờ đặt sân', restore: 'Khôi phục phiếu chưa nhận sân', checkIn: 'Bàn giao / nhận sân', complete: 'Trả sân / hoàn tất', noShow: 'Đánh dấu không đến', history: 'Lịch sử phiếu' };
const historyLabels = { BOOKING_RESCHEDULED: 'Đổi giờ đặt sân', BOOKING_ARRIVED: 'Khách đã đến', BOOKING_ARRIVAL_CORRECTED: 'Sửa phiếu không đến', BOOKING_NO_SHOW_RESTORED: 'Khôi phục phiếu chưa nhận sân', BOOKING_CHECKED_IN: 'Bàn giao sân', BOOKING_COMPLETED: 'Trả sân', BOOKING_AUTO_COMPLETED: 'Tự kết thúc theo lịch', BOOKING_NO_SHOW: 'Không đến', BOOKING_CANCELLED: 'Hủy phiếu' };

export default function BookingOperationsPanel({ bookings, onAction, onCancel, isAdmin = false }) {
  const headingRef = useRef(null);
  const [notice, setNotice] = useState('');
  const [group, setGroup] = useState('active');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null);
  const [actual, setActual] = useState('');
  const [endTime, setEndTime] = useState('');
  const [scheduleQuote, setScheduleQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonRequested, setReasonRequested] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [balance, setBalance] = useState(null);
  const [history, setHistory] = useState([]);
  const [now, setNow] = useState(Date.now());
  const submitting = useRef(false);
  const dialogRef = useRef(null);
  const base = isAdmin ? '/admin/bookings' : '/staff/bookings';
  const newSchedule = dialog?.action === 'reschedule' ? reschedulePreview(dialog.booking, actual, endTime) : null;
  const quoteKey = newSchedule ? `${dialog.booking.id}/${newSchedule.startAt}/${newSchedule.endAt}` : '';
  const quoteReady = !!quoteKey && scheduleQuote?.key === quoteKey;
  useEffect(() => {
    setScheduleQuote(null);
    setQuoteLoading(false);
    if (dialog?.action !== 'reschedule' || !newSchedule?.withinHours) return undefined;
    let active = true;
    setQuoteLoading(true); setError('');
    const timer = setTimeout(() => {
      api(`${base}/${dialog.booking.id}/reschedule-preview`, { method: 'POST', body: {
        startAt: newSchedule.startAt, endAt: newSchedule.endAt,
        expectedStartAt: dialog.booking.startAt, expectedEndAt: dialog.booking.endAt,
      } }).then(data => { if (active) setScheduleQuote({ ...data, key: quoteKey }); })
        .catch(failure => { if (active) setError(failure.message); })
        .finally(() => { if (active) setQuoteLoading(false); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [quoteKey, base, dialog?.action, dialog?.booking.startAt, dialog?.booking.endAt]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), ['checkIn', 'complete'].includes(dialog?.action) ? 1000 : 30_000); return () => clearInterval(timer); }, [dialog?.action]);
  useEffect(() => {
    if (!dialog) return undefined;
    let active = true;
    const path = dialog.action === 'complete' ? 'balance' : dialog.action === 'history' ? 'history' : null;
    setDetailsLoading(!!path);
    if (path) api(`${base}/${dialog.booking.id}/${path}`).then(data => {
      if (!active) return;
      if (path === 'balance') setBalance(data); else setHistory(data);
    }).catch(failure => { if (active) setError(failure.message); })
      .finally(() => { if (active) setDetailsLoading(false); });
    return () => { active = false; };
  }, [dialog, base]);
  useEffect(() => {
    if (!dialog) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.querySelector('button')?.focus();
    const onKey = event => {
      if (event.key === 'Escape' && !submitting.current) setDialog(null);
      if (event.key !== 'Tab') return;
      const nodes = dialogRef.current?.querySelectorAll('button:not([disabled]),input:not([disabled]),textarea:not([disabled])');
      if (!nodes?.length) { event.preventDefault(); return; }
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (![...nodes].includes(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); return; }
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKey); if (previousFocus?.isConnected) previousFocus.focus(); else headingRef.current?.focus(); };
  }, [!!dialog]);
  useEffect(() => {
    if (!dialog) return;
    const body = dialogRef.current?.querySelector('.booking-dialog-body');
    if (body) body.scrollTop = 0;
    const target = dialogRef.current?.querySelector('form input:not([disabled]),form textarea:not([disabled])') || dialogRef.current?.querySelector('h2');
    target?.focus();
  }, [dialog?.booking.id, dialog?.action]);
  const currentBooking = dialog ? bookings.find(item => item.id === dialog.booking.id) || dialog.booking : null;
  const availableActions = currentBooking ? bookingActions(currentBooking, { isAdmin, canCancel: !!onCancel }, now) : [];

  function open(booking, action = 'details') {
    if (submitting.current) return;
    setDetailsLoading(['complete', 'history'].includes(action)); setNotice('');
    setNow(Date.now()); setActual(action === 'reschedule' ? bookingStartTime(booking) : ''); setReason(''); setReasonRequested(false); setError(''); setBalance(null); setHistory([]);
    setEndTime(action === 'reschedule' ? bookingStartTime({ startAt: booking.endAt }) : '');
    setScheduleQuote(null);
    setDialog({ booking, action });
  }
  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const permitted = availableActions.find(item => item.key === dialog.action);
    if (!permitted || permitted.disabled) { setError('Phiếu đã thay đổi hoặc chưa đủ điều kiện. Vui lòng quay lại chi tiết phiếu.'); return; }
    if (dialog.action === 'cancel' && !reason.trim()) { setError('Vui lòng nhập lý do hủy phiếu.'); return; }
    const preview = dialog.action === 'reschedule' ? reschedulePreview(dialog.booking, actual, endTime) : null;
    if (dialog.action === 'reschedule' && (!preview || !preview.withinHours || !quoteReady || quoteLoading)) {
      setError('Chọn lịch trong 06:00–23:00 cùng ngày, không giảm thời lượng và chờ kiểm tra tiền sân.'); return;
    }
    const submittedAt = Date.now(); setNow(submittedAt);
    if (dialog.action !== 'cancel' && (reasonRequested || needsLifecycleReason(currentBooking, dialog.action, null, submittedAt)) && !reason.trim()) {
      setError('Vui lòng nhập lý do nhận sân muộn hoặc xử lý phiếu.'); return;
    }
    submitting.current = true; setBusy(true); setError('');
    try {
      const saved = dialog.action === 'cancel' ? await onCancel(currentBooking, reason.trim()) : await onAction(dialog.booking.id, dialog.action, preview
        ? { startAt: preview.startAt, endAt: preview.endAt, expectedStartAt: dialog.booking.startAt, expectedEndAt: dialog.booking.endAt, expectedAdditionalAmount: scheduleQuote.additionalAmount }
        : dialog.action === 'complete' ? {} : { reason: reason.trim() || null });
      setDialog({ booking: saved || currentBooking, action: 'details' });
      setBalance(null); setHistory([]); setDetailsLoading(false);
      setNotice('Đã cập nhật phiếu thành công.');
    } catch (failure) {
      if (dialog.action === 'checkIn' && failure.code === 'REASON_REQUIRED') setReasonRequested(true);
      setError(failure.message);
    }
    finally { submitting.current = false; setBusy(false); }
  }
  const selected = bookingGroups.find(item => item[0] === group)?.[2];
  const rows = bookings.filter(booking => (!selected || selected.includes(booking.status)) && matchesRecordSearch(booking, search));
  const requiredReason = dialog && (reasonRequested || dialog.action === 'cancel' || needsLifecycleReason(currentBooking, dialog.action, null, now));
  return <div className="table-card booking-operations">
    <h2 ref={headingRef} tabIndex={-1}>Phiếu đặt sân</h2>
    <BookingGroupFilter bookings={bookings} value={group} onChange={setGroup} search={search} onSearchChange={setSearch} visibleCount={rows.length}/>
    <p className="booking-table-hint">Bấm vào sân hoặc lịch đặt để xem chi tiết và thao tác.</p>
    <div className="table-scroll"><table className="bookings-table booking-overview"><thead><tr><th>Phiếu / Khách</th><th>Sân / Lịch đặt</th><th>Trạng thái</th><th>Giờ thực tế</th></tr></thead><tbody>{rows.map(booking => <tr key={booking.id}>
      <td data-label="Phiếu / Khách"><b>{booking.bookingCode}</b><div>{booking.guestName}</div><small>{booking.guestPhone}</small></td>
      <td data-label="Sân / Lịch đặt" className="booking-schedule-cell"><button type="button" className="booking-schedule-button" aria-haspopup="dialog" aria-label={`Mở chi tiết phiếu ${booking.bookingCode}, ${booking.courtName}`} onClick={() => open(booking)}><b>{booking.courtName}</b><span>{scheduleText(booking)}</span><small>{Number(booking.itemsAmount) > 0 ? `Tổng bill: ${money(booking.totalAmount)} (Sân ${money(booking.courtAmount)} + Đồ ${money(booking.itemsAmount)})` : `Tiền sân: ${money(booking.totalAmount)}`}</small>{booking.items?.some(i => i.itemKind !== 'LOAN') && <span className="booking-addons-pill">🥤 {booking.items.filter(i => i.itemKind !== 'LOAN').map(i => `${i.productName} × ${i.quantity}`).join(', ')}</span>}{booking.items?.some(i => i.itemKind === 'LOAN') && <span className="booking-addons-pill is-loan">🏓 Mượn: {booking.items.filter(i => i.itemKind === 'LOAN').map(i => `${i.productName} × ${i.quantity}`).join(', ')}</span>}<span className="booking-open-hint">Xem chi tiết <span aria-hidden="true">↗</span></span></button></td>
      <td data-label="Trạng thái"><span className="badge" data-status={booking.status}>{bookingStatusLabel(booking.status)}</span>{booking.noShowReviewRequired && <p className="booking-operation-warning">Phí cần quản lý đối soát.</p>}</td>
      <td data-label="Giờ thực tế"><BookingTimes booking={booking}/></td>
    </tr>)}</tbody></table></div>{!rows.length && <p role="status">{search.trim() ? 'Không tìm thấy phiếu phù hợp trong nhóm đã chọn.' : 'Không có phiếu trong nhóm này.'}</p>}
    {dialog && createPortal(<div className="booking-operation-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !submitting.current) setDialog(null); }}><section ref={dialogRef} className="booking-operation-dialog" role="dialog" aria-modal="true" aria-labelledby="booking-operation-title" aria-busy={busy}>
      <header className="booking-dialog-header"><div><span className="eyebrow">PHIẾU ĐẶT SÂN · {currentBooking.bookingCode}</span><h2 id="booking-operation-title" tabIndex={-1}>{actionLabels[dialog.action]}</h2></div><button type="button" className="booking-operation-close" aria-label="Đóng chi tiết phiếu" disabled={busy} onClick={() => setDialog(null)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
      <BookingDialogNavigation action={dialog.action} busy={busy} onSelect={action => open(currentBooking, action)}/>
      <div className="booking-dialog-body">
      {!['details', 'history'].includes(dialog.action) && <button type="button" className="booking-dialog-back" disabled={busy} onClick={() => open(currentBooking)}>← Quay lại chi tiết phiếu</button>}
      {notice && <p className="inline-message" role="status">{notice}</p>}
      {dialog.action === 'details' ? <>
        <BookingSummary booking={currentBooking}/>
        <div className="booking-detail-times"><h3>Giờ thực tế</h3><BookingTimes booking={currentBooking} recorded/></div>
        {currentBooking.noShowReviewRequired && <p className="inline-message error">Đã sửa phiếu không đến; phí cần quản lý đối soát.</p>}
        {availableActions.length > 0 && <><h3>Thao tác với phiếu</h3>
        <BookingActionMenu booking={currentBooking} isAdmin={isAdmin} canCancel={!!onCancel} now={now} onSelect={action => open(currentBooking, action)}/></>}
      </> : <>
      <p className="booking-dialog-context"><b>{currentBooking.guestName}</b> · {currentBooking.courtName}<br/>{scheduleText(currentBooking)}</p>
      {detailsLoading && <p role="status">Đang tải thông tin…</p>}
      {dialog.action === 'history' ? <div>{history.map((entry, index) => <article className="booking-operation-history" key={index}><b>{historyLabels[entry.action] || entry.action}</b><p>{entry.reason}</p><small>{entry.actor || 'Hệ thống'} · Ghi nhận {localTime(entry.recordedAt)}</small></article>)}{!detailsLoading && !history.length && !error && <p>Chưa có thao tác được ghi nhận.</p>}</div>
        : <form className="form-stack" onSubmit={submit}>
          {dialog.action === 'reschedule' ? <>
            <div className="booking-reschedule-times"><label>Giờ bắt đầu mới<input type="time" step="60" min="06:00" max="23:00" required disabled={busy || currentBooking.status === 'CHECKED_IN'} value={actual} onChange={event => {
              const moved = reschedulePreview(dialog.booking, event.target.value);
              setActual(event.target.value);
              if (moved) setEndTime(bookingStartTime({ startAt: moved.endAt }));
              setScheduleQuote(null);
            }}/></label>
            <label>Giờ kết thúc mới<input type="time" step="60" min="06:00" max="23:00" required disabled={busy} value={endTime} onChange={event => { setEndTime(event.target.value); setScheduleQuote(null); }}/></label></div>
            {currentBooking.status === 'CHECKED_IN' && <p>Phiếu đang chơi: giữ nguyên giờ bắt đầu, chọn giờ kết thúc muộn hơn để gia hạn.</p>}
            {newSchedule ? <div className="detail-card"><p><b>Lịch mới:</b> {localTime(newSchedule.startAt)} – {localTime(newSchedule.endAt)}</p>{!newSchedule.withinHours && <p className="inline-message error">Lịch mới vượt giờ mở cửa 06:00–23:00.</p>}</div> : <p className="inline-message error">Giờ kết thúc phải sau giờ bắt đầu và không giảm thời lượng đã đặt.</p>}
            {quoteLoading && <p role="status">Đang kiểm tra lịch trống và tính tiền…</p>}
            {quoteReady && <div className="booking-settlement" aria-live="polite"><div><span>Tiền chơi thêm</span><b>{money(scheduleQuote.additionalAmount)}</b></div><div><span>Tổng tiền sân mới</span><b>{money(scheduleQuote.totalAmount)}</b></div><div><span>Đã thu (sau hoàn tiền)</span><b>{money(scheduleQuote.paidAmount)}</b></div><div className="booking-settlement-remaining"><span>Còn phải thu</span><strong>{money(scheduleQuote.remainingAmount)}</strong></div><small>Giữ nguyên tiền cọc và tiền đã thu. Gia hạn không tự ghi nhận thanh toán.</small></div>}
            <p>Hệ thống kiểm tra lại lịch trống và giá khi xác nhận.</p>
          </> : ['checkIn', 'complete'].includes(dialog.action) && <LifecycleRecordingTime now={now} action={dialog.action}/>}
          {dialog.action === 'cancel' && <p>Hủy phiếu đặt sân này. Vui lòng nhập lý do; các khoản thanh toán được đối soát theo quy trình hiện tại.</p>}
          {dialog.action === 'restore' && <p>Đưa phiếu về Chưa nhận sân để quản lý tiếp tục xử lý. Phí không đến và các khoản thanh toán được giữ lại để đối soát.</p>}
          {dialog.action === 'checkIn' && requiredReason && <p className="booking-late-notice">Đã quá giờ bắt đầu đặt sân. Vui lòng ghi lý do nhận sân muộn.</p>}
          {dialog.action === 'complete' && balance && <BookingSettlement balance={balance} booking={currentBooking}/>}
          <BookingReasonField action={dialog.action} required={requiredReason} reason={reason} busy={busy} onChange={setReason}/>
          <button type="submit" className={`btn ${dialog.action === 'cancel' ? 'danger' : 'primary'}`}  disabled={busy || detailsLoading || (dialog.action === 'complete' && !balance) || (dialog.action === 'reschedule' && (!newSchedule?.withinHours || !quoteReady || quoteLoading))}>{busy ? 'Đang lưu…' : dialog.action === 'reschedule' ? 'Xác nhận đổi giờ' : dialog.action === 'cancel' ? 'Xác nhận hủy phiếu' : dialog.action === 'checkIn' ? 'Xác nhận nhận sân' : dialog.action === 'complete' ? 'Xác nhận trả sân' : 'Xác nhận'}</button>
        </form>}
      </>}
      {error && <p className="inline-message error" role="alert">{error}</p>}
      </div>
    </section></div>, document.body)}
  </div>;
}


function scheduleText(booking) {
  const from = localTime(booking.startAt), to = localTime(booking.endAt);
  const sameDate = from.slice(6) === to.slice(6);
  return sameDate ? `${from.slice(0, 5)}–${to.slice(0, 5)} · ${from.slice(6)}` : `${from} – ${to}`;
}

export function BookingTimes({ booking, recorded = false }) {
  const earlierArrival = recorded && booking.arrivedAt && (!booking.checkedInAt || Date.parse(booking.arrivedAt) !== Date.parse(booking.checkedInAt));
  const scheduledCompletion = booking.status === 'COMPLETED' && !booking.completedAt && booking.completionRecordedAt;
  const times = [...(scheduledCompletion ? [['Tự kết thúc theo lịch', booking.endAt, booking.completionRecordedAt]] : []), ...(earlierArrival ? [['Đến (lịch sử)', booking.arrivedAt, booking.arrivalRecordedAt]] : []), ['Nhận sân', booking.checkedInAt, booking.checkInRecordedAt], ['Trả sân', booking.completedAt, booking.completionRecordedAt]].filter(([, time]) => time);
  return times.length ? <div className="booking-times">{times.map(([label, time, saved]) => <div key={label}><span>{label}: {localTime(time)}</span>{recorded && saved && <small>Ghi nhận: {localTime(saved)}</small>}</div>)}</div> : <span className="booking-empty-time">Chưa ghi nhận</span>;
}

function BookingSummary({ booking }) {
  const purchaseItems = (booking.items || []).filter(i => i.itemKind !== 'LOAN');
  const loanItems = (booking.items || []).filter(i => i.itemKind === 'LOAN');
  const hasPurchase = purchaseItems.length > 0;
  return <>
    <div className="booking-detail-grid">
      <div><small>Khách hàng</small><b>{booking.guestName}</b><span>{booking.guestPhone}</span></div>
      <div><small>Trạng thái</small><span className="badge" data-status={booking.status}>{bookingStatusLabel(booking.status)}</span></div>
      <div><small>Sân / Lịch đặt</small><b>{booking.courtName}</b><span>{scheduleText(booking)}</span></div>
      <div><small>{hasPurchase ? 'Tổng bill (sân & thức uống)' : 'Tiền sân'}</small><b>{money(booking.totalAmount)}</b>{hasPurchase && <span>Sân: {money(booking.courtAmount)} · Đồ: {money(booking.itemsAmount)}</span>}</div>
    </div>
    {hasPurchase && <div className="booking-items-box">
      <div className="booking-items-box-head"><b>Thức uống đã gọi</b><span>{money(booking.itemsAmount)}</span></div>
      <ul>{purchaseItems.map(item => <li key={item.id}><span>{item.productName} × {item.quantity}</span><b>{money(item.lineTotal)}</b></li>)}</ul>
    </div>}
    {loanItems.length > 0 && <div className="booking-items-box is-loan">
      <div className="booking-items-box-head"><b>Phụ kiện khách hàng mượn</b><span>Miễn phí (0 ₫)</span></div>
      <ul>{loanItems.map(item => <li key={item.id}><span>{item.productName} × {item.quantity}</span><b>{item.status === 'RETURNED' ? 'Đã trả' : 'Đang mượn'}</b></li>)}</ul>
    </div>}
  </>;
}

export function BookingActionMenu({ booking, isAdmin, canCancel, now, onSelect }) {
  const actions = bookingActions(booking, { isAdmin, canCancel }, now);
  return <>{[false, true].map(danger => {
    const group = actions.filter(item => ['danger', 'warning'].includes(item.tone) === danger);
    return group.length > 0 && <div key={String(danger)} className={`booking-dialog-actions${danger ? ' booking-dialog-actions-danger' : ''}`}>{group.map(action => <div key={action.key}><button type="button" className={`booking-dialog-action ${action.tone || 'neutral'}`} disabled={action.disabled} title={action.hint || undefined} onClick={() => onSelect(action.key)}>{action.label}</button>{action.hint && <small>{action.hint}</small>}</div>)}</div>;
  })}</>;
}


export function LifecycleRecordingTime({ now, action }) {
  return <div className="booking-recording-time"><div><span>{action === 'complete' ? 'Giờ trả sân' : 'Giờ nhận sân'}</span><small>Tự động ghi nhận khi xác nhận</small></div><time dateTime={new Date(now).toISOString()}>{lifecycleClock(now)}</time></div>;
}

export function BookingSettlement({ balance, booking }) {
  const purchaseItems = (booking?.items || []).filter(i => i.itemKind !== 'LOAN');
  const loanItems = (booking?.items || []).filter(i => i.itemKind === 'LOAN');
  const hasPurchase = purchaseItems.length > 0;
  return <div className="booking-settlement">
    {hasPurchase && <>
      <div><span>Tiền sân</span><b>{money(booking.courtAmount)}</b></div>
      <div><span>Thức uống ({purchaseItems.map(i => `${i.productName} × ${i.quantity}`).join(', ')})</span><b>{money(booking.itemsAmount)}</b></div>
    </>}
    {loanItems.length > 0 && <div><span>Phụ kiện mượn (thu hồi khi trả sân)</span><b>{loanItems.map(i => `${i.productName} × ${i.quantity}`).join(', ')}</b></div>}
    <div><span>{hasPurchase ? 'Tổng bill (sân & thức uống)' : 'Tổng tiền sân'}</span><b>{money(balance.totalAmount)}</b></div>
    <div><span>Đã thu (sau hoàn tiền)</span><b>{money(balance.paidAmount)}</b></div>
    <div className="booking-settlement-remaining"><span>Còn phải thu</span><strong>{money(balance.remainingAmount)}</strong></div>
    <small>Xác nhận trả sân đồng nghĩa đã nhận đủ khoản còn phải thu tại quầy. Chỉ bấm sau khi đã nhận tiền.</small>
  </div>;
}

export function BookingReasonField({ action, required, reason, busy, onChange }) {
  if (!required || ['complete', 'reschedule'].includes(action)) return null;
  return <label>{action === 'cancel' ? 'Lý do hủy phiếu' : action === 'checkIn' ? 'Lý do nhận sân muộn' : 'Lý do'} <span aria-hidden="true">*</span><textarea rows="3" maxLength={action === 'cancel' ? 500 : 400} disabled={busy} required value={reason} placeholder={action === 'checkIn' ? 'Ví dụ: khách đến trễ, nhân viên quên bấm nhận sân…' : ''} onChange={event => onChange(event.target.value)}/></label>;
}

export function BookingGroupFilter({ bookings, value, onChange, search = '', onSearchChange, visibleCount }) {
  const selected = bookingGroups.find(([key]) => key === value)?.[2];
  const count = visibleCount ?? (selected ? bookings.filter(booking => selected.includes(booking.status)).length : bookings.length);
  return <div className="booking-filter-toolbar"><label className="booking-group-filter"><span>Nhóm phiếu</span><select aria-label="Nhóm phiếu" value={value} onChange={event => onChange(event.target.value)}>{bookingGroups.map(([key, label, statuses]) => <option key={key} value={key}>{label} ({statuses ? bookings.filter(booking => statuses.includes(booking.status)).length : bookings.length})</option>)}</select></label>{onSearchChange && <label className="booking-record-search"><span>Tìm kiếm phiếu sân</span><input type="search" value={search} onChange={event => onSearchChange(event.target.value)} placeholder="Mã phiếu, tên, số điện thoại hoặc tên sân…"/></label>}<span className="booking-filter-count" role="status">Hiển thị <b>{count}</b> / {bookings.length} phiếu</span></div>;
}

export function BookingDialogNavigation({ action, busy, onSelect }) {
  if (!['details', 'history'].includes(action)) return null;
  return <nav className="booking-dialog-navigation" aria-label="Thông tin và lịch sử phiếu">{[['details', 'Chi tiết phiếu'], ['history', 'Lịch sử']].map(([key, label]) => <button key={key} type="button" className={action === key ? 'active' : ''} aria-pressed={action === key} disabled={busy} onClick={() => onSelect(key)}>{label}</button>)}</nav>;
}
