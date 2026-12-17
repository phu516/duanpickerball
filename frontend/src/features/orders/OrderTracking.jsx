import { Check, CheckCircle2, Clock3, Package, QrCode, Truck, UserCheck, AlertCircle } from 'lucide-react';
import { localTime } from '../../shared/utils/format';
import './OrderTracking.css';

const descriptions = {
  CONFIRMED: 'Đơn đã xác nhận, cửa hàng đang chuẩn bị sản phẩm.',
  PREPARING: 'Cửa hàng đang chuẩn bị sản phẩm của bạn.',
  READY_FOR_PICKUP: 'Đơn đã sẵn sàng. Bạn có thể đến quầy PickleZone để nhận hàng.',
  SHIPPING: 'Đơn hàng đang được giao đến bạn.',
  RECEIVED: 'Đã ghi nhận nhận hàng, cửa hàng đang hoàn tất đơn.',
  COMPLETED: 'Cảm ơn bạn đã mua hàng tại PickleZone.',
  DELIVERY_FAILED: 'Cửa hàng sẽ liên hệ bạn để hỗ trợ giao lại hoặc nhận hàng trả về.',
  RETURN_PENDING: 'Sản phẩm đang được chuyển về cửa hàng.',
  RETURNED: 'Cửa hàng đã nhận lại sản phẩm.',
  REFUND_PENDING: 'Cửa hàng đang xử lý khoản tiền cần hoàn cho bạn.',
  CANCELLED: 'Đơn hàng đã được đóng.',
};

export function orderTrackingStatus(order) {
  if (order.status === 'NEW') {
    if (Number(order.paidAmount || 0) >= Number(order.totalAmount)) return 'Đang chờ xác nhận';
    if (Number(order.paidAmount || 0) === 0 && order.tracking?.paymentDeadline
      && Date.parse(order.tracking.paymentDeadline) <= Date.now()) return 'Hết thời gian thanh toán';
    return 'Chờ thanh toán QR';
  }
  return {
    CONFIRMED: 'Đang chuẩn bị đơn', PREPARING: 'Đang chuẩn bị đơn',
    READY_FOR_PICKUP: 'Sẵn sàng nhận tại quầy', SHIPPING: 'Đang giao hàng',
    RECEIVED: 'Đã nhận hàng', COMPLETED: 'Giao hàng thành công',
    DELIVERY_FAILED: 'Giao hàng không thành công', RETURN_PENDING: 'Đang hoàn hàng',
    RETURNED: 'Đã nhận hàng trả về', REFUND_PENDING: 'Chờ hoàn tiền', CANCELLED: 'Đã hủy đơn',
  }[order.status] || 'Đơn hàng đang được xử lý';
}

export default function OrderTracking({ order, payment }) {
  const tracking = order.tracking || {};
  const paid = Number(order.paidAmount || 0) >= Number(order.totalAmount);
  const review = payment?.status === 'REVIEW_REQUIRED';
  const title = review && order.status === 'NEW' ? 'Đang kiểm tra giao dịch' : orderTrackingStatus(order);
  const current = order.status === 'NEW' ? (paid ? 1 : 0)
    : { CONFIRMED: 2, PREPARING: 2, READY_FOR_PICKUP: 3, SHIPPING: 3, RECEIVED: 4, COMPLETED: 5 }[order.status] ?? -1;
  const issue = ['DELIVERY_FAILED', 'RETURN_PENDING', 'RETURNED', 'REFUND_PENDING', 'CANCELLED'].includes(order.status);
  const StatusIcon = issue || review ? AlertCircle : order.status === 'COMPLETED' ? CheckCircle2
    : order.status === 'SHIPPING' ? Truck : order.status === 'NEW' && !paid ? QrCode : Package;
  const steps = [
    ['Thanh toán QR', QrCode, paid ? payment?.paidAt : null],
    ['Xác nhận đơn', Clock3, tracking.confirmedAt],
    ['Chuẩn bị hàng', Package, null],
    [order.fulfillmentMethod === 'STORE_PICKUP' ? 'Nhận tại quầy' : 'Đang giao', Truck, tracking.shippedAt],
    ['Đã nhận hàng', UserCheck, tracking.receivedAt],
    ['Hoàn tất', CheckCircle2, tracking.completedAt],
  ];
  const description = review ? 'Giao dịch cần được cửa hàng đối soát trước khi xác nhận đơn.'
    : order.status === 'NEW' ? paid ? 'Thanh toán đã được ghi nhận. Cửa hàng sẽ sớm xác nhận đơn của bạn.'
      : 'Thanh toán QR để cửa hàng xác nhận và chuẩn bị đơn của bạn.'
      : descriptions[order.status];
  return <section className={'order-tracking' + (issue || review ? ' has-issue' : '')}
    aria-label="Theo dõi đơn hàng" aria-live="polite">
    <div className="order-tracking-intro">
      <span className="order-tracking-symbol"><StatusIcon size={28} strokeWidth={1.6}/></span>
      <div><span className="order-tracking-kicker">TÌNH TRẠNG ĐƠN HÀNG</span><h2>{title}</h2><p>{description}</p></div>
    </div>
    {tracking.failureReason && <p className="order-tracking-alert">Lý do giao không thành công · {tracking.failureReason}</p>}
    <ol className="order-tracking-steps">{steps.map(([label, Icon, at], index) => {
      const done = index < current || (current === 5 && index === 5) || (index === 0 && paid);
      const active = index === current;
      return <li key={label} className={(done ? 'is-complete ' : '') + (active ? 'is-current' : '')}
        aria-current={active ? 'step' : undefined}>
        <span className="order-tracking-dot" aria-hidden="true">{done ? <Check size={18}/> : <Icon size={18}/>}</span>
        <div><strong>{label}</strong>{at && <time dateTime={at}>{localTime(at)}</time>}
          {active && !done && <small>Đang xử lý</small>}</div>
      </li>;
    })}</ol>
  </section>;
}
