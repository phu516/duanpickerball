import { bookingStatusLabel } from '../bookingLifecycle';
import { useEffect, useState } from 'react';
import { navigate } from '../../../app/router';
import { guestBookingApi } from '../api/guestBookingApi';
import { paymentApi } from '../../payments/api/paymentApi';
import PaymentPanel from '../../payments/PaymentPanel';
import { bookingTokenKey, localTime, money } from '../../../shared/utils/format';
import { consumePaymentSuccess, isConfirmedBooking, queuePaymentSuccess } from '../../payments/bookingPaymentFlow';

export default function BookingDetailPage({ code }) {
  const token = sessionStorage.getItem(bookingTokenKey(code));
  const [booking, setBooking] = useState(null);
  const [payment, setPayment] = useState(null);
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    async function loadBooking() {
      try {
        const [payments, loadedBooking] = await Promise.all([
          paymentApi.bookingList(code, token), guestBookingApi.detail(code, token),
        ]);
        const deposit = payments.find(item => item.purpose === 'DEPOSIT' && item.status === 'SUCCEEDED')
          ?? payments.find(item => item.purpose === 'DEPOSIT');
        const currentPayment = deposit?.status === 'PENDING'
          ? await paymentApi.bookingDetail(code, token, deposit.paymentId) : deposit;
        // A pending payment sync may have just confirmed the booking.
        const currentBooking = deposit?.status === 'PENDING' && currentPayment.status !== 'PENDING'
          ? await guestBookingApi.detail(code, token) : loadedBooking;
        if (!active) return;
        if (currentBooking.status === 'HOLD') {
          navigate(`/booking-payments/${code}`);
          return;
        }
        setPayment(currentPayment);
        setBooking(currentBooking);
        // A payOS redirect is only a hint; both server records must confirm success.
        const returned = new URLSearchParams(location.search);
        if (returned.get('status') === 'PAID' && isConfirmedBooking(currentBooking)) {
          queuePaymentSuccess(code, currentPayment, sessionStorage);
        }
        if (consumePaymentSuccess(code, currentPayment, currentBooking, sessionStorage)) {
          setDepositModalOpen(true);
        }
      } catch (error) {
        if (active) setMessage(error.message);
      }
    }
    loadBooking();
    return () => { active = false; };
  }, [code, token]);

  if (!token) return <section className="container section narrow"><h1>Không có quyền truy cập phiếu</h1><p>Phiếu chỉ mở bằng token được cấp trên trình duyệt lúc đặt. Nếu đã mất token, liên hệ quản lý để xác minh.</p></section>;

  const confirmed = booking && (payment?.status === 'SUCCEEDED'
    || ['CONFIRMED', 'ARRIVED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW'].includes(booking.status));

  if (!booking) return <section className="container section narrow">
    <span className="eyebrow">THANH TOÁN CỌC</span>
    <h1>Đang kiểm tra trạng thái đặt sân</h1>
    {message ? <p className="inline-message error" role="alert">{message}</p>
      : <p className="inline-message" role="status">Vui lòng chờ trong giây lát...</p>}
  </section>;

  if (!confirmed) return <section className="container section narrow">
    <span className="eyebrow">THANH TOÁN CỌC</span>
    <h1>Chưa xác nhận đặt sân</h1>
    <p className="inline-message error">Phiếu chưa được xác nhận thanh toán cọc. Vui lòng liên hệ quản lý nếu bạn đã chuyển tiền.</p>
  </section>;

  return <section className="container section narrow">
    <span className="eyebrow">PHIẾU ĐẶT SÂN</span><h1>{code}</h1>
    <a className="btn outline" href={`#/my-bookings/${encodeURIComponent(code)}`}>Mở phiếu để xuất trình tại sân</a>
    <div className="detail-card">
      <div className="detail-top"><h2>{booking.courtName}</h2><span className="badge">{bookingStatusLabel(booking.status)}</span></div>
      <div className="detail-row"><span>Khách đặt</span><b>{booking.guestName}</b></div>
      <div className="detail-row"><span>Giờ chơi</span><b>{localTime(booking.startAt)} – {localTime(booking.endAt)}</b></div>
      <div className="detail-row"><span>Tiền sân</span><b>{money(booking.courtAmount ?? booking.totalAmount)}</b></div>
      {booking.items?.length > 0 && <>
        {booking.items.map(item => <div key={item.id} className="detail-row"><span>{item.productName} × {item.quantity}</span><b>{money(item.lineTotal)}</b></div>)}
        <div className="detail-row"><span>Tổng bill (sân &amp; thức uống)</span><b>{money(booking.totalAmount)}</b></div>
      </>}
      <div className="detail-row"><span>Tiền cọc</span><b>{money(booking.depositRequired)}</b></div>
      {booking.status === 'CONFIRMED' && <p className="booking-cancellation-contact">
        Nếu muốn hủy phiếu, vui lòng liên hệ trực tiếp admin để trao đổi.
      </p>}
      <PaymentPanel payment={payment} token={token} modal isOpen={depositModalOpen} onClose={() => setDepositModalOpen(false)}/>
    </div>
  </section>;
}
