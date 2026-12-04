export const bookingStatusLabel = status => ({
  HOLD: 'Chờ cọc', CONFIRMED: 'Chưa đến', ARRIVED: 'Đã đến – chờ sân',
  CHECKED_IN: 'Đang chơi', COMPLETED: 'Đã trả sân', NO_SHOW: 'Không đến',
  CANCELLED: 'Đã hủy', EXPIRED: 'Hết hạn',
}[status] || status);

export const bookingGroups = [
  ['active', 'Đang phục vụ', ['CONFIRMED', 'ARRIVED', 'CHECKED_IN']],
  ['waiting', 'Chưa đến', ['CONFIRMED']], ['arrived', 'Đã đến, chờ sân', ['ARRIVED']],
  ['playing', 'Đang chơi', ['CHECKED_IN']], ['done', 'Đã trả sân', ['COMPLETED']],
  ['noShow', 'Không đến', ['NO_SHOW']], ['all', 'Tất cả', null],
];

export function needsLifecycleReason(booking, action, actual, now = Date.now()) {
  if (action === 'noShow' || booking.status === 'NO_SHOW') return true;
  const time = actual ? new Date(actual).getTime() : now;
  if (time < now - 5 * 60_000) return true;
  if (action === 'complete') return time < new Date(booking.endAt).getTime();
  return now > new Date(booking.startAt).getTime() + (booking.lateArrivalGraceMinutes ?? 30) * 60_000;
}

export const localInputTime = (value = Date.now()) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
