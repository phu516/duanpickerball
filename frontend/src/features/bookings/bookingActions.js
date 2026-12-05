import { localTime } from '../../shared/utils/format.js';

export function bookingActions(booking, { isAdmin = false, canCancel = false } = {}, now = Date.now()) {
  const actions = [];
  if (booking.status === 'CONFIRMED') actions.push({ key: 'arrive', label: 'Khách đã đến', tone: 'primary' });
  if (['CONFIRMED', 'ARRIVED'].includes(booking.status)) {
    const earliest = Date.parse(booking.startAt) - 30 * 60_000;
    actions.push({ key: 'checkIn', label: 'Nhận sân', tone: 'primary', disabled: now < earliest,
      hint: now < earliest ? `Nhận sân từ ${localTime(earliest)}` : '' });
    actions.push({ key: 'reschedule', label: 'Đổi giờ' });
  }
  if (booking.status === 'CHECKED_IN') actions.push({ key: 'complete', label: 'Trả sân', tone: 'complete' });
  if (isAdmin && booking.status === 'NO_SHOW') actions.push({ key: 'arrive', label: 'Sửa thành đã đến' });
  actions.push({ key: 'history', label: 'Lịch sử' });
  if (isAdmin && booking.status === 'CONFIRMED') {
    const earliest = Date.parse(booking.startAt) + (booking.lateArrivalGraceMinutes ?? 30) * 60_000;
    actions.push({ key: 'noShow', label: 'Không đến', tone: 'warning', disabled: now < earliest,
      hint: now < earliest ? `Có thể ghi nhận từ ${localTime(earliest)}` : '' });
  }
  if (canCancel && ['HOLD', 'CONFIRMED', 'ARRIVED'].includes(booking.status))
    actions.push({ key: 'cancel', label: 'Hủy phiếu', tone: 'danger' });
  return actions;
}
