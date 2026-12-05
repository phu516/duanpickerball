import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../shared/api/apiClient';
import { localTime, money } from '../../shared/utils/format';
import { bookingGroups, bookingStatusLabel, localInputTime, needsLifecycleReason, bookingStartTime, reschedulePreview } from './bookingLifecycle';
import './BookingOperationsPanel.css';

const actionLabels = { reschedule: 'Đổi giờ đặt sân', arrive: 'Ghi nhận khách đã đến', checkIn: 'Bàn giao / nhận sân', complete: 'Trả sân / hoàn tất', noShow: 'Đánh dấu không đến', history: 'Lịch sử phiếu' };
const historyLabels = { BOOKING_RESCHEDULED: 'Đổi giờ đặt sân', BOOKING_ARRIVED: 'Khách đã đến', BOOKING_ARRIVAL_CORRECTED: 'Sửa phiếu không đến', BOOKING_CHECKED_IN: 'Bàn giao sân', BOOKING_COMPLETED: 'Trả sân', BOOKING_NO_SHOW: 'Không đến', BOOKING_CANCELLED: 'Hủy phiếu' };

export default function BookingOperationsPanel({ bookings, onAction, onCancel, isAdmin = false }) {
  const [group, setGroup] = useState('active');
  const [dialog, setDialog] = useState(null);
  const [actual, setActual] = useState('');
  const [changedTime, setChangedTime] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [balance, setBalance] = useState(null);
  const [history, setHistory] = useState([]);
  const [now, setNow] = useState(Date.now());
  const submitting = useRef(false);
  const dialogRef = useRef(null);
  const base = isAdmin ? '/admin/bookings' : '/staff/bookings';
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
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
      if (!nodes?.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKey); previousFocus?.focus(); };
  }, [!!dialog]);
  function open(booking, action) {
    setActual(action === 'reschedule' ? bookingStartTime(booking) : localInputTime()); setChangedTime(false); setReason(''); setError(''); setBalance(null); setHistory([]);
    setDialog({ booking, action });
  }
  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const preview = dialog.action === 'reschedule' ? reschedulePreview(dialog.booking, actual) : null;
    if (dialog.action === 'reschedule' && (!preview || !preview.withinHours)) {
      setError('Lịch mới phải nằm trong 06:00–23:00 cùng ngày và giữ nguyên thời lượng.'); return;
    }
    const occurredAt = dialog.action !== 'reschedule' && changedTime ? new Date(actual).toISOString() : null;
    if (needsLifecycleReason(dialog.booking, dialog.action, occurredAt) && !reason.trim()) {
      setError('Vui lòng nhập lý do xác nhận muộn, sửa phiếu hoặc trả sân sớm.'); return;
    }
    submitting.current = true; setBusy(true); setError('');
    try {
      await onAction(dialog.booking.id, dialog.action, preview
        ? { startAt: preview.startAt, expectedStartAt: dialog.booking.startAt }
        : { occurredAt, reason: reason.trim() || null });
      setDialog(null);
    } catch (failure) { setError(failure.message); }
    finally { submitting.current = false; setBusy(false); }
  }
  const selected = bookingGroups.find(item => item[0] === group)?.[2];
  const rows = selected ? bookings.filter(booking => selected.includes(booking.status)) : bookings;
  const requiredReason = dialog && needsLifecycleReason(dialog.booking, dialog.action, changedTime ? actual : null, now);
  const newSchedule = dialog?.action === 'reschedule' ? reschedulePreview(dialog.booking, actual) : null;
  return <div className="table-card booking-operations">
    <h2>Phiếu đặt sân</h2>
    <div className="tabs" aria-label="Nhóm phiếu">{bookingGroups.map(([key, label, statuses]) => <button key={key} type="button" className={group === key ? 'active' : ''} aria-pressed={group === key} onClick={() => setGroup(key)}>{label} ({statuses ? bookings.filter(item => statuses.includes(item.status)).length : bookings.length})</button>)}</div>
    <div className="table-scroll"><table className="bookings-table"><thead><tr><th>Phiếu / Khách</th><th>Sân / Lịch đặt</th><th>Trạng thái</th><th>Giờ thực tế</th><th>Thao tác</th></tr></thead><tbody>{rows.map(booking => <tr key={booking.id}>
      <td><b>{booking.bookingCode}</b><div>{booking.guestName}</div><small>{booking.guestPhone}</small></td>
      <td><b>{booking.courtName}</b><div>{localTime(booking.startAt)} – {localTime(booking.endAt)}</div><small>Tiền sân: {money(booking.totalAmount)}</small></td>
      <td><span className="badge">{bookingStatusLabel(booking.status)}</span>{booking.noShowReviewRequired && <p className="booking-operation-warning">Đã sửa phiếu không đến; phí cần quản lý đối soát.</p>}</td>
      <td>{[['Đến', booking.arrivedAt, booking.arrivalRecordedAt], ['Nhận sân', booking.checkedInAt, booking.checkInRecordedAt], ['Trả sân', booking.completedAt, booking.completionRecordedAt]].map(([label, time, recorded]) => time && <div key={label}>{label}: {localTime(time)}<small>Ghi nhận: {localTime(recorded)}</small></div>)}</td>
      <td className="actions-cell">
        {['CONFIRMED', 'ARRIVED'].includes(booking.status) && <button type="button" className="booking-action" onClick={() => open(booking, 'reschedule')}>Đổi giờ</button>}
        {booking.status === 'CONFIRMED' && <button type="button" className="booking-action booking-action-check-in" onClick={() => open(booking, 'arrive')}>Khách đã đến</button>}
        {['CONFIRMED', 'ARRIVED'].includes(booking.status) && <button type="button" className="booking-action booking-action-check-in" disabled={now < Date.parse(booking.startAt) - 30 * 60_000} title={`Bàn giao sân từ ${localTime(Date.parse(booking.startAt) - 30 * 60_000)}`} onClick={() => open(booking, 'checkIn')}>Nhận sân</button>}
        {booking.status === 'CHECKED_IN' && <button type="button" className="booking-action booking-action-complete" onClick={() => open(booking, 'complete')}>Trả sân / Hoàn tất</button>}
        {isAdmin && booking.status === 'CONFIRMED' && <button type="button" className="booking-action booking-action-no-show" disabled={now < Date.parse(booking.startAt) + (booking.lateArrivalGraceMinutes ?? 30) * 60_000} onClick={() => open(booking, 'noShow')}>Không đến</button>}
        {isAdmin && booking.status === 'NO_SHOW' && <button type="button" className="booking-action" onClick={() => open(booking, 'arrive')}>Sửa thành đã đến</button>}
        {onCancel && ['HOLD', 'CONFIRMED', 'ARRIVED'].includes(booking.status) && <button type="button" className="booking-action booking-action-cancel" onClick={() => onCancel(booking)}>Hủy phiếu</button>}
        <button type="button" className="booking-action" onClick={() => open(booking, 'history')}>Lịch sử</button>
      </td>
    </tr>)}</tbody></table></div>{!rows.length && <p>Không có phiếu trong nhóm này.</p>}
    {dialog && createPortal(<div className="booking-operation-backdrop"><section ref={dialogRef} className="booking-operation-dialog" role="dialog" aria-modal="true" aria-labelledby="booking-operation-title">
      <button type="button" className="btn outline" disabled={busy} onClick={() => setDialog(null)}>Đóng</button>
      <h2 id="booking-operation-title">{actionLabels[dialog.action]}</h2><p><b>{dialog.booking.bookingCode}</b> · {dialog.booking.guestName} · {dialog.booking.courtName}</p>
      <p>Lịch đặt: {localTime(dialog.booking.startAt)} – {localTime(dialog.booking.endAt)}</p>
      {detailsLoading && <p role="status">Đang tải thông tin…</p>}
      {dialog.action === 'history' ? <div>{history.map((entry, index) => <article className="booking-operation-history" key={index}><b>{historyLabels[entry.action] || entry.action}</b><p>{entry.reason}</p><small>{entry.actor || 'Hệ thống'} · Ghi nhận {localTime(entry.recordedAt)}</small></article>)}{!detailsLoading && !history.length && !error && <p>Chưa có thao tác được ghi nhận.</p>}</div>
        : <form className="form-stack" onSubmit={submit}>
          {dialog.action === 'reschedule' ? <>
            <label>Giờ bắt đầu mới<input type="time" step="60" min="06:00" max="23:00" required disabled={busy} value={actual} onChange={event => setActual(event.target.value)}/></label>
            {newSchedule && <div className="detail-card"><p><b>Lịch mới:</b> {localTime(newSchedule.startAt)} – {localTime(newSchedule.endAt)}</p><p>Giữ nguyên thời lượng, tiền sân {money(dialog.booking.totalAmount)} và tiền cọc.</p>{!newSchedule.withinHours && <p className="inline-message error">Lịch mới vượt giờ mở cửa 06:00–23:00.</p>}</div>}
            <p>Hệ thống kiểm tra sân trống khi xác nhận. Đổi giờ chưa bàn giao sân cho khách.</p>
          </> : dialog.action !== 'noShow' && <label>Giờ thực tế<input type="datetime-local" required max={localInputTime(now)} value={actual} onChange={event => { setActual(event.target.value); setChangedTime(true); }}/></label>}
          {dialog.action === 'arrive' && <p>Ghi nhận khách đã đến và đang chờ; giờ đặt và giá sân được giữ nguyên.</p>}
          {dialog.action === 'checkIn' && <p>Ghi nhận thời điểm thực tế bàn giao sân. Khách đến sớm có thể tiếp tục chờ trước giờ được nhận sân.</p>}
          {dialog.action === 'complete' && <><p>Trả sân ngay khi khách rời sân và mở lại thời gian còn dư. Tiền sân vẫn tính theo lịch đã đặt.</p>{balance && <div className="detail-card"><div className="detail-row"><span>Tổng tiền sân</span><b>{money(balance.totalAmount)}</b></div><div className="detail-row"><span>Đã thu (sau hoàn tiền)</span><b>{money(balance.paidAmount)}</b></div><div className="detail-row"><span>Còn phải thu</span><b>{money(balance.remainingAmount)}</b></div><p>Hoàn tất chỉ ghi nhận trả sân; việc thu hoặc hoàn tiền được xử lý riêng.</p></div>}</>}
          {dialog.action !== 'reschedule' && <label>Lý do {requiredReason ? '*' : '(không bắt buộc)'}<textarea maxLength={400} required={!!requiredReason} value={reason} onChange={event => setReason(event.target.value)}/></label>}
          <button type="submit" className="btn primary" disabled={busy || detailsLoading || (dialog.action === 'complete' && !balance) || (dialog.action === 'reschedule' && !newSchedule?.withinHours)}>{busy ? 'Đang lưu…' : dialog.action === 'reschedule' ? 'Xác nhận đổi giờ' : 'Xác nhận'}</button>
        </form>}
      {error && <p className="inline-message error" role="alert">{error}</p>}
    </section></div>, document.body)}
  </div>;
}
