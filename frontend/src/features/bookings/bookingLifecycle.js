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
  if (action === 'reschedule') return false;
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

// Court schedules stay in Vietnam time even when an employee's browser uses another zone.
export const bookingStartTime = booking => new Date(Date.parse(booking.startAt) + 7 * 60 * 60_000).toISOString().slice(11, 16);
export function reschedulePreview(booking, time) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const day = new Date(Date.parse(booking.startAt) + 7 * 60 * 60_000).toISOString().slice(0, 10);
  const start = Date.parse(`${day}T${time}:00+07:00`);
  const duration = Date.parse(booking.endAt) - Date.parse(booking.startAt);
  if (!Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0) return null;
  const end = start + duration;
  const withinHours = start >= Date.parse(`${day}T06:00:00+07:00`) && end <= Date.parse(`${day}T23:00:00+07:00`);
  return { startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(), withinHours };
}
