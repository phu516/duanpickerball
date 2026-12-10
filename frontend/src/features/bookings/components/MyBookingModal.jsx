import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coffee, Lock, Plus, QrCode, X } from 'lucide-react';
import { api } from '../../../shared/api/apiClient';
import { guestBookingApi } from '../api/guestBookingApi';
import { bookingStatusLabel } from '../bookingLifecycle';
import { localTime, money } from '../../../shared/utils/format';
import CourtAddonsModal from './CourtAddonsModal';

function formatVnDate(iso) {
  if (!iso) return '';
  const local = localTime(iso);
  return local.slice(6) || local;
}
function formatVnTime(iso) {
  if (!iso) return '';
  return localTime(iso).slice(0, 5);
}

export default function MyBookingModal({ bookingCode, onClose, onUpdated }) {
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [addonsOpen, setAddonsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [addonError, setAddonError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!bookingCode) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    setNotice('');
    api(`/me/bookings/${encodeURIComponent(bookingCode)}`)
      .then(data => { if (active) setTicket(data); })
      .catch(e => { if (active) setError(e.message || 'Không tải được thông tin phiếu.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [bookingCode]);

  useEffect(() => {
    if (!bookingCode) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = e => {
      if (e.key === 'Escape' && !addonsOpen && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [bookingCode, addonsOpen, busy, onClose]);

  if (!bookingCode) return null;

  const booking = ticket?.booking;
  const balance = ticket?.balance;
  const status = ticket?.status || booking?.status;
  const canOrderAddons = booking && ['HOLD', 'CONFIRMED', 'ARRIVED', 'CHECKED_IN'].includes(status)
    && Date.parse(booking.endAt) > Date.now();
  const items = booking?.items || [];
  const purchaseItems = items.filter(i => i.itemKind !== 'LOAN');
  const loanItems = items.filter(i => i.itemKind === 'LOAN');

  async function saveAddons(selected) {
    if (!selected.length) { setAddonsOpen(false); return; }
    setBusy(true);
    setAddonError('');
    setNotice('');
    try {
      const updatedTicket = await guestBookingApi.addMyItems(
        bookingCode,
        selected.map(i => ({ variantId: i.variantId || null, loanAccessoryId: i.loanAccessoryId || null, quantity: i.quantity, kind: i.kind }))
      );
      setTicket(updatedTicket);
      setAddonsOpen(false);
      setNotice('Đã cập nhật thức uống & phụ kiện vào phiếu sân.');
      onUpdated?.();
    } catch (e) {
      setAddonError(e.message || 'Không thể cập nhật món vào phiếu.');
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="booking-overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="booking-dialog" role="dialog" aria-modal="true" aria-label={`Phiếu đặt sân ${bookingCode}`}>
        <div className="booking-dialog-top">
          <span>{booking ? `${booking.courtName} · ${booking.bookingCode}` : `Phiếu ${bookingCode}`}</span>
          <button type="button" className="booking-dialog-close" aria-label="Đóng" disabled={busy} onClick={onClose}><X size={20}/></button>
        </div>
        <div className="booking-dialog-scroll">
          <section className="booking-panel">
            {loading && <p role="status">Đang tải thông tin phiếu…</p>}
            {error && <p className="inline-message error" role="alert">{error}</p>}
            {booking && <>
              <div className="panel-heading my-booking-heading">
                <div>
                  <span className="eyebrow">PHIẾU ĐẶT SÂN · {booking.bookingCode}</span>
                  <h2>Thông tin đặt sân của bạn</h2>
                  <p>Lịch sân và thông tin đặt cố định. Bạn có thể gọi thêm thức uống hoặc mượn vợt, bóng ngay bên dưới.</p>
                </div>
                <span className={`customer-booking-status ${String(status).toLowerCase()}`}>{bookingStatusLabel(status)}</span>
              </div>

              <div className="form-grid booking-form">
                <div className="schedule-fields my-booking-locked-fields">
                  <label>Ngày chơi<input disabled readOnly value={formatVnDate(booking.startAt)}/></label>
                  <label>Bắt đầu<input disabled readOnly value={formatVnTime(booking.startAt)}/></label>
                  <label>Kết thúc<input disabled readOnly value={formatVnTime(booking.endAt)}/></label>
                </div>

                <div className="booking-addons-field">
                  <span className="booking-addons-label">Thức uống &amp; Mượn vợt, bóng tại sân</span>
                  <button
                    type="button"
                    className={`booking-addons-trigger${items.length > 0 ? ' has-items' : ''}`}
                    disabled={!canOrderAddons || busy}
                    onClick={() => { setAddonError(''); setAddonsOpen(true); }}
                  >
                    <span className="booking-addons-icon"><Coffee size={19}/></span>
                    <span className="booking-addons-copy">
                      <b>{items.length > 0 ? `Đang có ${items.reduce((s, i) => s + i.quantity, 0)} món trên phiếu` : 'Chọn thức uống / mượn vợt, bóng'}</b>
                      <small>{items.length > 0 ? items.map(i => `${i.itemKind === 'LOAN' ? '[Mượn] ' : ''}${i.productName} × ${i.quantity}`).join(', ') : 'Bấm để gọi thêm nước hoặc mượn vợt, bóng miễn phí'}</small>
                    </span>
                    {canOrderAddons && <span className="booking-addons-action"><Plus size={16}/> Chọn thêm</span>}
                  </button>
                </div>

                <label className="booking-note-field my-booking-locked-note">
                  <span>Ghi chú <Lock size={12}/></span>
                  <textarea disabled readOnly value={booking.note || 'Không có ghi chú'}/>
                </label>

                {items.length > 0 && <div className="my-booking-items-summary">
                  {purchaseItems.length > 0 && <div className="my-booking-items-group">
                    <b>Thức uống đã gọi</b>
                    <ul>{purchaseItems.map(item => <li key={item.id}><span>{item.productName} × {item.quantity}</span><b>{money(item.lineTotal)}</b></li>)}</ul>
                  </div>}
                  {loanItems.length > 0 && <div className="my-booking-items-group">
                    <b>Vợt &amp; Bóng đang mượn</b>
                    <ul>{loanItems.map(item => <li key={item.id}><span>{item.productName} × {item.quantity}</span><b>{item.status === 'RETURNED' ? 'Đã trả' : 'Miễn phí (0 ₫)'}</b></li>)}</ul>
                  </div>}
                </div>}

                {notice && <p className="inline-message" role="status">{notice}</p>}

                <div className="booking-quote-summary" aria-live="polite">
                  <div><span>Tiền sân</span><b>{money(booking.courtAmount ?? booking.totalAmount)}</b></div>
                  {Number(booking.itemsAmount) > 0 && <div><span>Thức uống đã gọi</span><b>{money(booking.itemsAmount)}</b></div>}
                  <div><span>Tổng bill</span><b>{money(booking.totalAmount)}</b></div>
                  <div><span>Đã thanh toán / cọc</span><b>{money(balance?.paidAmount ?? 0)}</b></div>
                  <div className="booking-quote-deposit"><span>Còn lại thanh toán khi trả sân</span><strong>{money(balance?.remainingAmount ?? booking.totalAmount)}</strong></div>
                </div>

                <div className="form-actions">
                  <a className="btn outline my-booking-qr-link" href={`#/my-bookings/${encodeURIComponent(booking.bookingCode)}`} onClick={onClose}>
                    <QrCode size={16}/> Xem mã QR check-in
                  </a>
                  <button type="button" className="btn primary" onClick={onClose}>Xong</button>
                </div>
              </div>
            </>}
          </section>
        </div>
      </div>
      <CourtAddonsModal
        isOpen={addonsOpen}
        confirmLabel="Thêm vào phiếu sân"
        busy={busy}
        error={addonError}
        onClose={() => { if (!busy) setAddonsOpen(false); }}
        onConfirm={saveAddons}
      />
    </div>,
    document.body
  );
}
