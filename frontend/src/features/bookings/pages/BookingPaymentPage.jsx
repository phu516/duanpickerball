import { useCallback, useEffect, useRef, useState } from 'react';
import { navigate } from '../../../app/router';
import { bookingTokenKey, money } from '../../../shared/utils/format';
import { paymentApi } from '../../payments/api/paymentApi';
import PaymentPanel from '../../payments/PaymentPanel';
import { guestBookingApi } from '../api/guestBookingApi';
import { bookingCheckout } from '../../payments/bookingCheckout';
import { isConfirmedBooking, queuePaymentSuccess } from '../../payments/bookingPaymentFlow';
import { mobileBankCheckoutOs } from '../../payments/mobileBank';

export default function BookingPaymentPage({ code }) {
  const phoneCheckout = Boolean(mobileBankCheckoutOs());
  const token = sessionStorage.getItem(bookingTokenKey(code));
  const [booking, setBooking] = useState(null);
  const [payment, setPayment] = useState(null);
  const [modalOpen, setModalOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [finishing, setFinishing] = useState(false);
  const completionRef = useRef(null);
  useEffect(() => () => { completionRef.current = null; }, [code, token]);

  const finishPayment = useCallback(async paidPayment => {
    if (paidPayment.status !== 'SUCCEEDED') return;
    const key = `${code}:${paidPayment.paymentId}`;
    if (completionRef.current?.key === key) return completionRef.current.promise;
    setFinishing(true);
    setMessage('');
    const completion = { key, promise: null };
    completion.promise = Promise.resolve().then(async () => {
      const updatedBooking = await guestBookingApi.detail(code, token);
      if (completionRef.current !== completion) return;
      setBooking(updatedBooking);
      if (!isConfirmedBooking(updatedBooking)) {
        setMessage('Đã nhận giao dịch nhưng phiếu chưa được xác nhận. Vui lòng liên hệ quản lý.');
        return;
      }
      queuePaymentSuccess(code, paidPayment, sessionStorage);
      navigate(`/bookings/${code}`);
    }).catch(error => {
      if (completionRef.current === completion) {
        setMessage('Đã nhận thanh toán nhưng chưa tải được phiếu. Vui lòng thử xác nhận lại.');
      }
      throw error;
    }).finally(() => {
      if (completionRef.current === completion) {
        completionRef.current = null;
        setFinishing(false);
      }
    });
    completionRef.current = completion;
    return completion.promise;
  }, [code, token]);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    async function loadPayment() {
      try {
        const returned = new URLSearchParams(location.search);
        const cancelled = returned.get('cancel') === 'true' || returned.get('status') === 'CANCELLED';
        const { booking: currentBooking, payment: currentPayment } = await bookingCheckout.load(code, token, { cancelled });
        if (!active) return;
        setBooking(currentBooking);
        if (currentBooking.status === 'HOLD' && cancelled) {
          await guestBookingApi.release(code, token);
          returned.delete('cancel');
          returned.delete('status');
          const search = returned.toString();
          history.replaceState(null, '', `${location.pathname}${search ? `?${search}` : ''}${location.hash}`);
          if (active) navigate('/courts');
          return;
        }
        if (currentBooking.status !== 'HOLD') {
          if (isConfirmedBooking(currentBooking)) {
            navigate(`/bookings/${code}`);
          } else {
            setMessage('Phiếu giữ sân không còn hiệu lực. Vui lòng chọn lại khung giờ.');
          }
          return;
        }
        if (new Date(currentBooking.holdExpiresAt).getTime() <= Date.now()) {
          setMessage('Đã hết thời gian giữ sân. Vui lòng chọn lại khung giờ.');
          return;
        }
        setPayment(currentPayment);
        setModalOpen(true);
        if (currentPayment.status === 'SUCCEEDED') await finishPayment(currentPayment);
      } catch (error) {
        if (active) setMessage(error.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadPayment();
    return () => { active = false; };
  }, [code, token, finishPayment]);

  useEffect(() => {
    if (!token || payment?.status !== 'PENDING') return undefined;
    let active = true;
    let checking = false;
    async function refreshStatus() {
      if (checking || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        const updated = await paymentApi.bookingDetail(code, token, payment.paymentId);
        if (!active) return;
        setPayment(updated);
        if (updated.status === 'SUCCEEDED') await finishPayment(updated);
        else if (updated.status === 'FAILED') setMessage('Khoản thanh toán đã đóng. Bạn có thể thử thanh toán lại nếu thời gian giữ sân còn hiệu lực.');
      } catch { /* Retry on the next status check. */ }
      finally { checking = false; }
    }
    const timer = window.setInterval(refreshStatus, payment.provider === 'ZALOPAY' ? 10000 : 3000);
    window.addEventListener('focus', refreshStatus);
    document.addEventListener('visibilitychange', refreshStatus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshStatus);
      document.removeEventListener('visibilitychange', refreshStatus);
    };
  }, [code, token, payment?.paymentId, payment?.provider, payment?.status, finishPayment]);

  async function retryPayment() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const created = await paymentApi.booking(code, token, 'DEPOSIT');
      setPayment(created);
      setModalOpen(true);
      if (created.status === 'SUCCEEDED') await finishPayment(created);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function cancelUnpaid() {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await guestBookingApi.release(code, token);
      setBooking(updated);
      setModalOpen(false);
      navigate(isConfirmedBooking(updated) ? `/bookings/${code}` : '/courts');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }

  async function completeSandbox() {
    try {
      const updated = await paymentApi.sandboxComplete(payment.paymentId, token);
      setPayment(updated);
      if (updated.status === 'SUCCEEDED') await finishPayment(updated);
    } catch (error) { setMessage(error.message); }
  }

  if (!token) return <section className="container section narrow"><h1>Không có quyền truy cập thanh toán</h1><p>Vui lòng mở lại trang trên trình duyệt đã đặt sân.</p></section>;

  return <section className="container section narrow">
    <span className="eyebrow">THANH TOÁN CỌC</span>
    <h1>Hoàn tất thanh toán để đặt sân</h1>
    <p>Phiếu đặt sân sẽ được xác nhận sau khi hệ thống nhận tiền cọc.</p>
    {message && <p className="inline-message error" role="alert">{message}</p>}
    {loading && <div className="payment-qr-placeholder" role="status">Đang chuẩn bị thanh toán…</div>}
    {finishing && <p className="inline-message" role="status">Đang xác nhận phiếu đặt sân…</p>}
    {payment?.status === 'SUCCEEDED' && !finishing && <button type="button" className="btn primary" onClick={() => finishPayment(payment).catch(() => {})}>Xác nhận lại phiếu</button>}
    {booking?.status === 'HOLD' && <div className="detail-card">
      <div className="detail-row"><span>Sân</span><b>{booking.courtName}</b></div>
      <div className="detail-row"><span>Tổng tiền sân</span><b>{money(booking.totalAmount)}</b></div>
      <div className="detail-row"><span>Tiền cọc cần thanh toán</span><b>{money(booking.depositRequired)}</b></div>
      {payment?.status === 'PENDING' && !modalOpen && <button type="button" className="btn primary" onClick={() => setModalOpen(true)}>Mở lại thanh toán cọc</button>}
      {payment?.status === 'FAILED' && <button type="button" className="btn primary" disabled={busy} onClick={retryPayment}>{busy ? 'Đang chuẩn bị…' : phoneCheckout ? 'Chọn lại ngân hàng' : 'Tạo mã QR mới'}</button>}
      {!payment && !loading && new Date(booking.holdExpiresAt).getTime() > Date.now() && <button type="button" className="btn primary" disabled={busy} onClick={retryPayment}>{busy ? 'Đang chuẩn bị…' : phoneCheckout ? 'Thử chọn ngân hàng' : 'Thử tạo mã QR'}</button>}
    </div>}
    {booking?.status === 'HOLD' && <button type="button" className="btn outline" disabled={busy || loading || finishing || ['REVIEW_REQUIRED', 'SUCCEEDED'].includes(payment?.status)} onClick={cancelUnpaid}>{busy ? 'Đang hủy giữ sân…' : 'Hủy thanh toán và về lịch sân'}</button>}
    <PaymentPanel payment={payment} token={token} onSandboxComplete={completeSandbox} modal isOpen={modalOpen} showSuccess={false} onClose={payment?.status === 'PENDING' || payment?.status === 'FAILED' ? cancelUnpaid : () => setModalOpen(false)}/>
  </section>;
}
