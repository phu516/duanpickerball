const orderStatuses = {
  NEW: 'Đơn mới', CONFIRMED: 'Đã xác nhận', PREPARING: 'Đang chuẩn bị',
  READY_FOR_PICKUP: 'Sẵn sàng nhận hàng', OUT_FOR_COURT_DELIVERY: 'Đang giao đến sân',
  OUT_FOR_DELIVERY: 'Đang giao hàng', SHIPPING: 'Đang giao hàng', DELIVERED: 'Đã giao hàng', COMPLETED: 'Hoàn tất',
  RECEIVED: 'Khách đã nhận hàng', DELIVERY_FAILED: 'Khách không nhận hàng', RETURN_PENDING: 'Chờ hoàn hàng',
  RETURNED: 'Đã nhận hàng trả về', REFUND_PENDING: 'Chờ hoàn tiền',
  CANCELLED: 'Đã hủy', EXPIRED: 'Hết hạn',
};
const paymentStatuses = {
  PENDING: 'Đang chờ', SUCCEEDED: 'Thành công', FAILED: 'Thất bại',
  REVIEW_REQUIRED: 'Cần đối soát', CANCELLED: 'Đã hủy', REFUNDED: 'Đã hoàn tiền',
};
const fulfillmentMethods = {
  STORE_PICKUP: 'Nhận tại cửa hàng', HOME_DELIVERY: 'Giao tận nơi', COURT_DELIVERY: 'Giao đến sân',
};
const paymentPurposes = { DEPOSIT: 'Tiền đặt cọc', BALANCE: 'Thanh toán phần còn lại', ORDER: 'Thanh toán đơn hàng' };
const paymentProviders = { SANDBOX: 'Thanh toán thử nghiệm', PAYOS: 'PayOS', CASH: 'Tiền mặt', BANK_TRANSFER: 'Chuyển khoản', MANUAL: 'Ghi nhận thủ công' };
const label = (labels, value) => labels[value] || 'Chưa xác định';
export const orderStatusLabel = value => label(orderStatuses, value);
export const paymentStatusLabel = value => label(paymentStatuses, value);
export const fulfillmentLabel = value => label(fulfillmentMethods, value);
export const paymentPurposeLabel = value => label(paymentPurposes, value);
export const paymentProviderLabel = value => label(paymentProviders, value);
