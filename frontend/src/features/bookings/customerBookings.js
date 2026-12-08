export const customerBookingFilters = [
  ['all', 'Tất cả'], ['upcoming', 'Sắp tới / đang chơi'],
  ['completed', 'Đã hoàn thành'], ['cancelled', 'Hủy / hết hạn / không đến'],
];

export function customerBookingStatus(booking, now = Date.now()) {
  return booking.status === 'HOLD' && Date.parse(booking.holdExpiresAt) <= now ? 'EXPIRED' : booking.status;
}

export function canPresentBooking(booking, now = Date.now()) {
  return ['CONFIRMED', 'ARRIVED', 'CHECKED_IN'].includes(customerBookingStatus(booking, now))
    && Date.parse(booking.endAt) > now;
}

export function bookingTicketMessage(booking, now = Date.now()) {
  const status = customerBookingStatus(booking, now);
  if (status === 'HOLD') return 'Phiếu đang chờ thanh toán cọc, chưa xác nhận đặt sân.';
  if (status === 'CANCELLED') return 'Phiếu đã hủy, không dùng để nhận sân.';
  if (status === 'EXPIRED') return 'Phiếu giữ chỗ đã hết hạn, không dùng để nhận sân.';
  if (status === 'NO_SHOW') return 'Phiếu đã ghi nhận không đến. Vui lòng liên hệ Admin nếu cần hỗ trợ.';
  if (status === 'COMPLETED') return 'Lượt chơi đã hoàn thành. Phiếu được lưu để bạn tra cứu.';
  if (!canPresentBooking(booking, now)) return 'Khung giờ chơi đã kết thúc. Vui lòng liên hệ Admin nếu cần đối chiếu.';
  return 'Xuất trình phiếu này tại quầy. Admin sẽ đối chiếu trên hệ thống trước khi bàn giao sân.';
}
