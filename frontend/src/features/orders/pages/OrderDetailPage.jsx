import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, MapPin, Phone, QrCode, ShoppingBag, UserRound } from 'lucide-react';
import { orderApi } from '../api/orderApi';
import { paymentApi } from '../../payments/api/paymentApi';
import PaymentPanel from '../../payments/PaymentPanel';
import { localTime, money, orderTokenKey } from '../../../shared/utils/format';
import { getOrderCheckout, clearOrderCheckout } from '../orderCheckout';
import OrderTracking from '../OrderTracking';
import ProductPhoto from '../../products/components/ProductPhoto';
import './OrderDetailPage.css';

export default function OrderDetailPage({ code }) {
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
      setMessage(prepared.paymentError || ''); setPaymentOpen(!!prepared.payment);
      return;
    }
    setOrder(null); setPayment(null); setPaymentOpen(false); setMessage('');
    orderApi.detail(code, token).then(value => { if (active) setOrder(value); }).catch(error => { if (active) setMessage(error.message); });
    paymentApi.orderList(code, token).then(list => {
      const latest = [...list].sort((a, b) => b.paymentId - a.paymentId)[0];
      if (latest) return paymentApi.orderDetail(code, token, latest.paymentId).then(value => { if (active) setPayment(value); });
    }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [code, token]);

  useEffect(() => {
    if (!token || !payment || payment.status !== 'PENDING') return undefined;
    let active = true;
    let checking = false;
    async function refreshStatus() {
      if (checking || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        const updated = await paymentApi.orderDetail(code, token, payment.paymentId);
        if (active) setPayment(updated);
        if (updated.status !== 'PENDING') {
          const currentOrder = await orderApi.detail(code, token);
          if (active) { setOrder(currentOrder); setPaymentOpen(false); }
        }
      } catch { /* Keep the QR visible and retry the next status check. */ }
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
  }, [code, token, payment?.paymentId, payment?.provider, payment?.status]);

  async function startPayment() {
    if (startingPayment.current) return;
    startingPayment.current = true; setPaymentBusy(true);
    try {
      const reusable = payment?.status === 'PENDING' && Date.parse(payment.expiresAt) > Date.now();
      const created = reusable ? payment : await paymentApi.order(code, token);
      setPayment(created);
      setPaymentOpen(true);
      setMessage('');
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

  const paidAmount = Number(order?.paidAmount ?? (payment?.status === 'SUCCEEDED' ? payment.amount : 0));
  const remaining = Math.max(0, Number(order?.totalAmount || 0) - paidAmount);
  const expired = order?.status === 'NEW' && paidAmount === 0 && remaining > 0 && order.tracking?.paymentDeadline
    && Date.parse(order.tracking.paymentDeadline) <= Date.now();
  const review = payment?.status === 'REVIEW_REQUIRED';
  const closed = ['CANCELLED', 'RETURN_PENDING', 'RETURNED', 'REFUND_PENDING'].includes(order?.status);
  const canPay = order && ['NEW', 'CONFIRMED', 'PREPARING', 'SHIPPING', 'READY_FOR_PICKUP', 'RECEIVED'].includes(order.status)
    && remaining > 0 && !expired && !review;
  return <section className="container section order-detail-page">
    <a className="order-detail-back" href="#/order-tracking"><ArrowLeft size={16}/> Đơn hàng của bạn</a>
    <header className="order-detail-heading">
      <div><span className="eyebrow">THEO DÕI ĐƠN HÀNG</span><h1>{code}</h1>
        {order?.tracking?.createdAt && <p>Đặt lúc {localTime(order.tracking.createdAt)}</p>}</div>
    </header>
    {message && <p className="inline-message" role="status">{message}</p>}
    {!order && !message && <p role="status">Đang tải thông tin đơn hàng…</p>}
    {order && <div className="order-detail-layout">
      <div className="order-detail-main">
        <OrderTracking order={{ ...order, paidAmount }} payment={payment}/>
        <article className="order-detail-card">
          <h2><ShoppingBag size={20}/> Sản phẩm đã đặt</h2>
          <div className="order-detail-products">{order.items.map((item, index) =>
            <div key={item.sku || index} className="order-detail-product">
              <ProductPhoto src={item.imageUrl} alt={item.productName} className="order-detail-photo"/>
              <div className="order-detail-product-copy"><h3>{item.productName}</h3>
                <p>{item.variantLabel && item.variantLabel !== 'Mặc định' ? item.variantLabel + ' · ' : ''}{item.sku}</p>
                <small>{money(item.unitPrice)} × {item.quantity}</small></div>
              <strong>{money(item.unitPrice * item.quantity)}</strong>
            </div>)}</div>
          <div className="order-detail-costs"><div><span>Tạm tính</span><b>{money(order.subtotal)}</b></div>
            <div><span>Phí giao hàng</span><b>{money(order.deliveryFee)}</b></div>
            <div className="order-detail-total"><span>Tổng đơn hàng</span><strong>{money(order.totalAmount)}</strong></div>
          </div>
        </article>
      </div>
      <aside className="order-detail-sidebar">
        <section className="order-detail-card order-detail-payment">
          <h2><QrCode size={20}/> Thanh toán</h2>
          <span className={'order-payment-state ' + (remaining === 0 ? 'is-paid' : '')}>
            {remaining === 0 ? <CheckCircle2 size={16}/> : <Clock3 size={16}/>}
            {remaining === 0 ? 'Đã thanh toán đủ' : review ? 'Cần kiểm tra giao dịch' : closed ? 'Đơn đã đóng thanh toán' : 'Chờ thanh toán QR'}
          </span>
          <div className="order-detail-payment-amount"><span>{remaining === 0 ? 'Số tiền đã thanh toán' : 'Số tiền cần thanh toán'}</span>
            <strong>{money(remaining === 0 ? paidAmount : remaining)}</strong></div>
          {paidAmount > 0 && remaining > 0 && <p>Đã thanh toán {money(paidAmount)}</p>}
          {canPay && <>
            {order.status === 'NEW' && order.tracking?.paymentDeadline && Date.parse(order.tracking.paymentDeadline) > Date.now()
              && <p className="order-payment-deadline">
              <Clock3 size={15}/> Thanh toán trước {localTime(order.tracking.paymentDeadline)}</p>}
            <button className="btn primary" disabled={paymentBusy} onClick={startPayment}>
              <QrCode size={17}/>{paymentBusy ? 'Đang chuẩn bị QR…' : 'Tiếp tục thanh toán QR'}<ArrowRight size={16}/></button>
          </>}
          {expired && <p className="order-payment-notice">Đã hết thời gian thanh toán. Vui lòng chọn sản phẩm và đặt đơn mới.</p>}
          {review && <p className="order-payment-notice">Cửa hàng đang đối soát giao dịch của bạn.</p>}
        </section>
        <section className="order-detail-card">
          <h2><MapPin size={20}/>{order.fulfillmentMethod === 'HOME_DELIVERY' ? 'Giao đến' : 'Nơi nhận hàng'}</h2>
          <div className="order-detail-contact"><UserRound size={17}/><strong>{order.guestName}</strong></div>
          <div className="order-detail-contact"><Phone size={17}/><span>{order.guestPhone}</span></div>
          <p className="order-detail-address">{order.fulfillmentMethod === 'HOME_DELIVERY' ? order.deliveryAddress
            : order.fulfillmentMethod === 'COURT_DELIVERY' ? order.courtName : 'Quầy PickleZone'}</p>
        </section>
        {order.status === 'NEW' && paidAmount === 0 && !review &&
          <button className="order-detail-cancel" disabled={paymentBusy} onClick={cancel}>Hủy đơn hàng</button>}
      </aside>
      <PaymentPanel payment={payment} token={token} onSandboxComplete={completeSandbox} modal
        preferQr isOpen={paymentOpen} onClose={() => setPaymentOpen(false)}/>
    </div>}
  </section>;
}
