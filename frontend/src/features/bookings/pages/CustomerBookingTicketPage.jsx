import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ArrowLeft, Coffee, Copy, RefreshCw, Ticket } from 'lucide-react';
import { useCustomerBooking } from '../useCustomerBooking';
import { bookingStatusLabel } from '../bookingLifecycle';
import { bookingTicketMessage, canPresentBooking, customerBookingStatus } from '../customerBookings';
import { guestBookingApi } from '../api/guestBookingApi';
import CourtAddonsModal from '../components/CourtAddonsModal';
import { localTime, money } from '../../../shared/utils/format';
import './CustomerBookingsPage.css';

export default function CustomerBookingTicketPage({ code }) {
  const { data, loading, error, refresh } = useCustomerBooking(`/me/bookings/${encodeURIComponent(code)}`);
  const [qr, setQr] = useState({ code: '', image: '' });
  const [copied, setCopied] = useState('');
  const [addonsOpen, setAddonsOpen] = useState(false);
  const [addonsBusy, setAddonsBusy] = useState(false);
  const [addonsError, setAddonsError] = useState('');
  const [addonsNotice, setAddonsNotice] = useState('');
  const booking = data ? { ...data.booking, status: data.status } : null;
  const canPresent = booking && !error && canPresentBooking(booking);
  const canOrderAddons = booking && !error
    && ['HOLD', 'CONFIRMED', 'ARRIVED', 'CHECKED_IN'].includes(customerBookingStatus(booking))
    && Date.parse(booking.endAt) > Date.now();
  useEffect(() => {
    let active = true;
    if (canPresent) QRCode.toDataURL(code, { width: 280, margin: 3, errorCorrectionLevel: 'M' })
      .then(image => { if (active) setQr({ code, image }); }).catch(() => { if (active) setQr({ code, image: '' }); });
    return () => { active = false; };
  }, [code, !!canPresent]);
  async function copyCode() {
    try { await navigator.clipboard.writeText(code); setCopied('Đã sao chép mã phiếu.'); }
    catch { setCopied('Bạn có thể chọn và sao chép mã phiếu hiển thị bên trên.'); }
  }
  async function saveAddons(items) {
    if (!items.length) { setAddonsOpen(false); return; }
    setAddonsBusy(true); setAddonsError(''); setAddonsNotice('');
    try {
      await guestBookingApi.addMyItems(code, items.map(i => ({ variantId: i.variantId || null, loanAccessoryId: i.loanAccessoryId || null, quantity: i.quantity, kind: i.kind })));
      setAddonsNotice('Đã thêm thức uống vào phiếu và cập nhật tổng bill.');
      setAddonsOpen(false);
      refresh();
    } catch (e) {
      setAddonsError(e.message || 'Không thể thêm thức uống vào phiếu.');
    } finally {
      setAddonsBusy(false);
    }
  }
  return <section className="container section customer-ticket-page">
    <a className="customer-booking-back" href="#/my-bookings"><ArrowLeft size={18}/> Lịch đặt sân của tôi</a>
    <div className="section-heading"><div><span className="eyebrow">PICKLEZONE</span><h1>Phiếu đặt sân</h1></div>
      <button className="btn outline" type="button" disabled={loading} onClick={refresh}><RefreshCw size={18}/> Cập nhật phiếu</button></div>
    {error && <p className="inline-message error" role="alert">{error} <button type="button" onClick={refresh}>Thử lại</button></p>}
    {addonsNotice && <p className="inline-message" role="status">{addonsNotice}</p>}
    {loading && <p role="status">Đang đối chiếu trạng thái phiếu…</p>}
    {booking && <article className="customer-ticket">
      <header><span><Ticket size={24}/> PHIẾU ĐẶT SÂN</span><span className={`customer-booking-status ${customerBookingStatus(booking).toLowerCase()}`}>{bookingStatusLabel(customerBookingStatus(booking))}</span></header>
      <div className="customer-ticket-content"><div className="customer-ticket-info"><h2>{booking.courtName}</h2>
        <p className="customer-ticket-code">{booking.bookingCode}</p><button type="button" className="customer-ticket-copy" onClick={copyCode}><Copy size={16}/> Sao chép mã phiếu</button>
        {copied && <p role="status">{copied}</p>}
        <dl><div><dt>Khách đặt</dt><dd>{booking.guestName}</dd></div><div><dt>Số điện thoại</dt><dd>{booking.guestPhone}</dd></div>
          <div><dt>Bắt đầu</dt><dd>{localTime(booking.startAt)}</dd></div><div><dt>Kết thúc</dt><dd>{localTime(booking.endAt)}</dd></div>
          <div><dt>Tiền sân</dt><dd>{money(booking.courtAmount ?? booking.totalAmount)}</dd></div>
          {Number(booking.itemsAmount) > 0 && <div><dt>Thức uống &amp; vật dụng</dt><dd>{money(booking.itemsAmount)}</dd></div>}
          <div><dt>Tổng bill</dt><dd><strong>{money(booking.totalAmount)}</strong></dd></div>
          <div><dt>Cọc yêu cầu</dt><dd>{money(booking.depositRequired)}</dd></div>
          <div><dt>Đã thanh toán (sau hoàn tiền)</dt><dd>{money(data.balance.paidAmount)}</dd></div>
          {data.balance.refundedAmount > 0 && <div><dt>Đã hoàn tiền</dt><dd>{money(data.balance.refundedAmount)}</dd></div>}
          <div><dt>{booking.status === 'CANCELLED' ? 'Chênh lệch tiền sân' : 'Tiền còn lại cần thanh toán'}</dt><dd><strong>{money(data.balance.remainingAmount)}</strong></dd></div>
        </dl>
        <div className="customer-ticket-addons">
          <div className="customer-ticket-addons-head">
            <h3><Coffee size={17}/> Thức uống &amp; vật dụng đã gọi</h3>
            {canOrderAddons && <button type="button" className="btn primary" onClick={() => { setAddonsError(''); setAddonsOpen(true); }}><Coffee size={16}/> Chọn thêm</button>}
          </div>
          {booking.items?.length > 0 ? <ul className="customer-ticket-items">{booking.items.map(item => (
            <li key={item.id}><span>{item.itemKind === 'LOAN' ? '[Mượn] ' : ''}{item.productName} × {item.quantity}</span><b>{item.itemKind === 'LOAN' ? (item.status === 'RETURNED' ? 'Đã trả' : 'Miễn phí (0 ₫)') : money(item.lineTotal)}</b></li>
          ))}</ul> : <p className="customer-ticket-items-empty">Chưa gọi thêm thức uống hay mượn vợt, bóng.</p>}
        </div>
        {booking.cancelReason && <p>Lý do hủy: {booking.cancelReason}</p>}</div>
        <aside className={`customer-ticket-present ${canPresent ? '' : 'inactive'}`}>
          {canPresent ? <>{qr.code === code && qr.image ? <img src={qr.image} width="280" height="280" alt={`Mã QR tra cứu phiếu ${code}`}/>
            : <Ticket size={64}/>}<h3>Xuất trình tại quầy</h3><p>QR chứa mã phiếu để Admin tra cứu.</p></>
            : <><Ticket size={64}/><h3>Thông tin lịch sử</h3></>}
          <p>{bookingTicketMessage(booking)}</p><p className="customer-ticket-disclaimer">{canPresent ? 'Đây là QR tra cứu phiếu, không phải QR thanh toán.' : 'Không dùng màn hình này để xác nhận nhận sân.'}</p>
        </aside></div>
    </article>}
    <CourtAddonsModal isOpen={addonsOpen} confirmLabel="Thêm vào phiếu sân" busy={addonsBusy} error={addonsError} onClose={() => { if (!addonsBusy) setAddonsOpen(false); }} onConfirm={saveAddons}/>
  </section>;
}
