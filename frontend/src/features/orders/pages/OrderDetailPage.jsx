import { orderStatusLabel } from '../../../shared/utils/labels';
import { useEffect, useRef, useState } from 'react';
import { orderApi } from '../api/orderApi';
import { paymentApi } from '../../payments/api/paymentApi';
import PaymentPanel from '../../payments/PaymentPanel';
import { money, orderTokenKey } from '../../../shared/utils/format';
import { getOrderCheckout, clearOrderCheckout } from '../orderCheckout';
import { mobileBankCheckoutOs } from '../../payments/mobileBank';
import OrderTracking from '../OrderTracking';

export default function OrderDetailPage({ code }) {
  const phoneCheckout = Boolean(mobileBankCheckoutOs());
  const token = sessionStorage.getItem(orderTokenKey(code));
  const initial = getOrderCheckout(code);
  const preparedCheckout = useRef(initial);
  const [order, setOrder] = useState(initial?.order || null);
  const [payment, setPayment] = useState(initial?.payment || null);
  const [message, setMessage] = useState(initial?.paymentError || '');
  const [paymentOpen, setPaymentOpen] = useState(!!initial?.payment);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const startingPayment = useRef(false);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    let checking = false;
    async function refreshOrder() {
      if (checking || document.hidden) return;
      checking = true;
      try {
        const updated = await orderApi.detail(code, token);
        if (active) setOrder(updated);
      } catch (error) { if (active) setMessage(error.message); }
      finally { checking = false; }
    }
    const timer = window.setInterval(refreshOrder, 3000);
    window.addEventListener('focus', refreshOrder);
    document.addEventListener('visibilitychange', refreshOrder);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshOrder);
      document.removeEventListener('visibilitychange', refreshOrder);
    };
  }, [code, token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const prepared = preparedCheckout.current?.order.orderCode === code ? preparedCheckout.current : getOrderCheckout(code);
    preparedCheckout.current = prepared;
    clearOrderCheckout(code);
    if (prepared) {
      setOrder(prepared.order); setPayment(prepared.payment);
      setMessage(prepared.paymentError || (prepared.paymentMethod === 'COD' ? 'Đã đặt hàng thành công. Bạn sẽ thanh toán khi nhận hàng.' : '')); setPaymentOpen(!!prepared.payment);
      return;
    }
    setOrder(null); setPayment(null); setPaymentOpen(false); setMessage('');
    orderApi.detail(code, token).then(value => { if (active) setOrder(value); }).catch(error => { if (active) setMessage(error.message); });
    paymentApi.orderList(code, token).then(list => {
      if (list.length) return paymentApi.orderDetail(code, token, list[0].paymentId).then(value => { if (active) setPayment(value); });
    }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [code, token]);

  useEffect(() => {
    if (!token || !payment || payment.status !== 'PENDING') return undefined;
    let checking = false;
    async function refreshStatus() {
      if (checking || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        const updated = await paymentApi.orderDetail(code, token, payment.paymentId);
        setPayment(updated);
        if (updated.status !== 'PENDING') setOrder(await orderApi.detail(code, token));
      } catch { /* Keep the QR visible and retry the next status check. */ }
      finally { checking = false; }
    }
    const timer = window.setInterval(refreshStatus, payment.provider === 'ZALOPAY' ? 10000 : 3000);
    window.addEventListener('focus', refreshStatus);
    document.addEventListener('visibilitychange', refreshStatus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshStatus);
      document.removeEventListener('visibilitychange', refreshStatus);
    };
  }, [code, token, payment?.paymentId, payment?.provider, payment?.status]);

  async function startPayment() {
    if (startingPayment.current) return;
    startingPayment.current = true; setPaymentBusy(true);
    try {
      const created = payment?.status === 'PENDING' ? payment : await paymentApi.order(code, token);
      setPayment(created);
      setPaymentOpen(true);
      setMessage(created.provider === 'ZALOPAY' && phoneCheckout ? 'Chọn ngân hàng để thanh toán trên điện thoại.'
        : ['PAYOS', 'ZALOPAY'].includes(created.provider) ? 'Dùng mã QR để thanh toán đơn hàng.' : 'Đã mở khoản thanh toán.');
    } catch (error) { setMessage(error.message); }
    finally { startingPayment.current = false; setPaymentBusy(false); }
  }

  async function completeSandbox() {
    try {
      setPayment(await paymentApi.sandboxComplete(payment.paymentId, token));
      setOrder(await orderApi.detail(code, token));
      setMessage('Thanh toán thử thành công.');
    } catch (error) { setMessage(error.message); }
  }

  async function cancel() {
    try {
      setOrder(await orderApi.cancel(code, token));
      setPayment(null);
      setPaymentOpen(false);
      setMessage('Đã hủy đơn.');
    } catch (error) { setMessage(error.message); }
  }

  if (!token) return <section className="container section narrow"><h1>Không có quyền truy cập đơn hàng</h1><p>Chỉ trình duyệt đã tạo đơn có token để xem chi tiết.</p></section>;

  return <section className="container section narrow">
    <span className="eyebrow">ĐƠN HÀNG</span><h1>{code}</h1>
    <a href="#/order-tracking">Xem các đơn hàng đã đặt</a>
    {message && <p className="inline-message">{message}</p>}
    {order && <div className="detail-card">
      <div className="detail-top"><h2>{order.guestName}</h2><span className="badge">{orderStatusLabel(order.status)}</span></div>
      <OrderTracking order={order}/>
      <p>{order.fulfillmentMethod === 'COURT_DELIVERY' ? `Giao tới ${order.courtName}` : order.fulfillmentMethod === 'HOME_DELIVERY' ? 'Giao tận nơi' : 'Nhận tại cửa hàng'}</p>
      {order.deliveryAddress && <p><b>{order.fulfillmentMethod === 'COURT_DELIVERY' ? 'Ghi chú điểm giao:' : 'Địa chỉ nhận hàng:'}</b> {order.deliveryAddress}</p>}
      {order.items.map((item, index) => <div key={index} className="detail-row"><span>{item.productName} × {item.quantity}</span><b>{money(item.unitPrice * item.quantity)}</b></div>)}
      <div className="detail-row total"><span>Tổng cộng</span><b>{money(order.totalAmount)}</b></div>
      {['NEW', 'CONFIRMED', 'PREPARING', 'SHIPPING', 'READY_FOR_PICKUP', 'RECEIVED'].includes(order.status)
        && <div className="button-row">{Number(order.paidAmount || 0) < Number(order.totalAmount) && payment?.status !== 'SUCCEEDED'
          && <button className="btn primary" disabled={paymentBusy} onClick={startPayment}>{paymentBusy ? 'Đang chuẩn bị thanh toán…' : payment?.status === 'PENDING' ? 'Tiếp tục thanh toán' : 'Thanh toán QR'}</button>}
          {order.status === 'NEW' && <button className="btn outline" disabled={paymentBusy} onClick={cancel}>Hủy đơn</button>}</div>}
      <PaymentPanel payment={payment} token={token} onSandboxComplete={completeSandbox} modal isOpen={paymentOpen} onClose={() => setPaymentOpen(false)}/>
    </div>}
  </section>;
}
