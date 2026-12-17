import { localTime, money } from '../../shared/utils/format';
import './OrderTracking.css';

const positions = { NEW: 0, CONFIRMED: 1, PREPARING: 1, READY_FOR_PICKUP: 2, SHIPPING: 2, RECEIVED: 3, COMPLETED: 4 };
const messages = {
  NEW: 'Đơn hàng đang chờ xác nhận',
  CONFIRMED: 'Đơn hàng đã được xác nhận, đang chuẩn bị giao',
  PREPARING: 'Đơn hàng đang được chuẩn bị',
  READY_FOR_PICKUP: 'Đơn hàng đã sẵn sàng, mời bạn đến nhận tại quầy',
  SHIPPING: 'Đơn hàng đang được giao',
  RECEIVED: 'Khách đã nhận hàng, đang chờ hoàn tất',
  COMPLETED: 'Giao hàng thành công — đã nhận hàng',
  DELIVERY_FAILED: 'Giao hàng không thành công',
  RETURN_PENDING: 'Hàng đang được chuyển về cửa hàng',
  RETURNED: 'Cửa hàng đã nhận hàng trả về',
  REFUND_PENDING: 'Đơn hàng đang chờ hoàn tiền',
  CANCELLED: 'Đơn hàng đã hủy',
};

export default function OrderTracking({ order }) {
  const tracking = order.tracking || {};
  const index = positions[order.status] ?? -1;
  const milestones = [
    ['Chờ xác nhận', tracking.createdAt],
    ['Đã xác nhận', tracking.confirmedAt],
    [order.fulfillmentMethod === 'STORE_PICKUP' ? 'Chờ nhận tại quầy' : 'Đang giao', tracking.shippedAt],
    ['Đã nhận hàng', tracking.receivedAt],
    ['Hoàn tất', tracking.completedAt],
  ];
  return <section className="order-tracking" aria-label="Theo dõi đơn hàng" aria-live="polite">
    <h2>Theo dõi đơn hàng</h2>
    <p className="order-tracking-status">{messages[order.status] || 'Đơn hàng đang được xử lý'}</p>
    {tracking.failureReason && <p>Lý do giao không thành công · {tracking.failureReason}</p>}
    <ol className="order-tracking-steps">{milestones.map(([label, at], step) =>
      <li key={label} className={index >= step || at ? 'is-reached' : ''} aria-current={index === step ? 'step' : undefined}>
        <span className="order-tracking-dot" aria-hidden="true"/>
        <div><strong>{label}</strong>{at && <time dateTime={at}>{localTime(at)}</time>}</div>
      </li>)}</ol>
    {order.paidAmount != null && <p>Thanh toán · <strong>{Number(order.paidAmount) >= Number(order.totalAmount)
      ? 'Đã thanh toán đủ' : Number(order.paidAmount) > 0
        ? `Đã thanh toán ${money(order.paidAmount)}, còn ${money(order.totalAmount - order.paidAmount)}` : 'Chưa thanh toán'}</strong></p>}
  </section>;
}
