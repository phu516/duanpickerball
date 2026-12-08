import test from 'node:test';
import assert from 'node:assert/strict';
import { canPresentBooking, customerBookingStatus, bookingTicketMessage } from './customerBookings.js';

const now = Date.parse('2026-12-08T10:00:00+07:00');
const booking = { status: 'CONFIRMED', endAt: '2026-12-08T11:00:00+07:00', holdExpiresAt: '2026-12-08T09:00:00+07:00' };
test('only confirmed or playing bookings before their end may show a check-in QR', () => {
  for (const status of ['CONFIRMED', 'ARRIVED', 'CHECKED_IN']) assert.equal(canPresentBooking({ ...booking, status }, now), true);
  for (const status of ['HOLD', 'CANCELLED', 'EXPIRED', 'NO_SHOW', 'COMPLETED']) assert.equal(canPresentBooking({ ...booking, status }, now), false);
  assert.equal(canPresentBooking({ ...booking, endAt: '2026-12-08T10:00:00+07:00' }, now), false);
});
test('an unpaid hold becomes expired at the exact deadline, without trusting a delayed expiry job', () => {
  const hold = { ...booking, status: 'HOLD', holdExpiresAt: '2026-12-08T10:00:00+07:00' };
  assert.equal(customerBookingStatus(hold, now - 1), 'HOLD');
  assert.equal(customerBookingStatus(hold, now), 'EXPIRED');
  assert.match(bookingTicketMessage(hold, now), /hết hạn/);
  assert.equal(customerBookingStatus(booking, now), 'CONFIRMED');
});
test('cancelled, completed, unpaid and elapsed tickets explain why they cannot be presented', () => {
  assert.match(bookingTicketMessage({ ...booking, status: 'CANCELLED' }, now), /đã hủy/);
  assert.match(bookingTicketMessage({ ...booking, status: 'COMPLETED' }, now), /hoàn thành/);
  assert.match(bookingTicketMessage({ ...booking, status: 'HOLD', holdExpiresAt: '2026-12-08T10:15:00+07:00' }, now), /chưa xác nhận/);
  assert.match(bookingTicketMessage(booking, now + 3_600_000), /kết thúc/);
});
