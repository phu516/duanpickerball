import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ArrowLeft, RefreshCw, Copy, Ticket } from 'lucide-react';
import { useCustomerBooking } from '../useCustomerBooking';
import { bookingStatusLabel } from '../bookingLifecycle';
import { bookingTicketMessage, canPresentBooking, customerBookingStatus } from '../customerBookings';
import { localTime, money } from '../../../shared/utils/format';
import './CustomerBookingsPage.css';

export default function CustomerBookingTicketPage({ code }) {
  const { data, loading, error, refresh } = useCustomerBooking(`/me/bookings/${encodeURIComponent(code)}`);
  const [qr, setQr] = useState({ code: '', image: '' });
  const [copied, setCopied] = useState('');
  const booking = data ? { ...data.booking, status: data.status } : null;
  const canPresent = booking && !error && canPresentBooking(booking);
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
  return <section className="container section customer-ticket-page">
    <a className="customer-booking-back" href="#/my-bookings"><ArrowLeft size={18}/> Lịch đặt sân của tôi</a>
    <div className="section-heading"><div><span className="eyebrow">PICKLEZONE</span><h1>Phiếu đặt sân</h1></div>
      <button className="btn outline" type="button" disabled={loading} onClick={refresh}><RefreshCw size={18}/> Cập nhật phiếu</button></div>
    {error && <p className="inline-message error" role="alert">{error} <button type="button" onClick={refresh}>Thử lại</button></p>}
    {loading && <p role="status">Đang đối chiếu trạng thái phiếu…</p>}
    {booking && <article className="customer-ticket">
      <header><span><Ticket size={24}/> PHIẾU ĐẶT SÂN</span><span className={`customer-booking-status ${customerBookingStatus(booking).toLowerCase()}`}>{bookingStatusLabel(customerBookingStatus(booking))}</span></header>
      <div className="customer-ticket-content"><div className="customer-ticket-info"><h2>{booking.courtName}</h2>
        <p className="customer-ticket-code">{booking.bookingCode}</p><button type="button" className="customer-ticket-copy" onClick={copyCode}><Copy size={16}/> Sao chép mã phiếu</button>
        {copied && <p role="status">{copied}</p>}
        <dl><div><dt>Khách đặt</dt><dd>{booking.guestName}</dd></div><div><dt>Số điện thoại</dt><dd>{booking.guestPhone}</dd></div>
          <div><dt>Bắt đầu</dt><dd>{localTime(booking.startAt)}</dd></div><div><dt>Kết thúc</dt><dd>{localTime(booking.endAt)}</dd></div>
          <div><dt>Tổng tiền sân</dt><dd>{money(booking.totalAmount)}</dd></div><div><dt>Cọc yêu cầu</dt><dd>{money(booking.depositRequired)}</dd></div>
          <div><dt>Đã thanh toán (sau hoàn tiền)</dt><dd>{money(data.balance.paidAmount)}</dd></div>
          {data.balance.refundedAmount > 0 && <div><dt>Đã hoàn tiền</dt><dd>{money(data.balance.refundedAmount)}</dd></div>}
          <div><dt>{booking.status === 'CANCELLED' ? 'Chênh lệch tiền sân' : 'Tiền sân còn lại'}</dt><dd>{money(data.balance.remainingAmount)}</dd></div>
        </dl>{booking.cancelReason && <p>Lý do hủy: {booking.cancelReason}</p>}</div>
        <aside className={`customer-ticket-present ${canPresent ? '' : 'inactive'}`}>
          {canPresent ? <>{qr.code === code && qr.image ? <img src={qr.image} width="280" height="280" alt={`Mã QR tra cứu phiếu ${code}`}/>
            : <Ticket size={64}/>}<h3>Xuất trình tại quầy</h3><p>QR chứa mã phiếu để Admin tra cứu.</p></>
            : <><Ticket size={64}/><h3>Thông tin lịch sử</h3></>}
          <p>{bookingTicketMessage(booking)}</p><p className="customer-ticket-disclaimer">{canPresent ? 'Đây là QR tra cứu phiếu, không phải QR thanh toán.' : 'Không dùng màn hình này để xác nhận nhận sân.'}</p>
        </aside></div>
    </article>}
  </section>;
}
