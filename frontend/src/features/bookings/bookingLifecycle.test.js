import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import { bookingGroups, bookingStatusLabel, needsLifecycleReason, bookingStartTime, reschedulePreview, lifecycleClock } from './bookingLifecycle.js';
import { bookingActions } from './bookingActions.js';

test('moving 08:00–10:00 to 07:45 keeps two hours and Vietnam date', () => {
  const original = { startAt: '2030-01-02T01:00:00Z', endAt: '2030-01-02T03:00:00Z' };
  assert.equal(bookingStartTime(original), '08:00');
  assert.deepEqual(reschedulePreview(original, '07:45'), { startAt: '2030-01-02T00:45:00.000Z', endAt: '2030-01-02T02:45:00.000Z', withinHours: true });
  assert.equal(needsLifecycleReason(original, 'reschedule', '07:45'), false);
});

test('rescheduling supports any minute and rejects malformed times or closing-hour overflow', () => {
  const original = { startAt: '2030-01-01T23:00:00Z', endAt: '2030-01-02T01:00:00Z' };
  assert.equal(reschedulePreview(original, '07:43').startAt, '2030-01-02T00:43:00.000Z');
  assert.equal(reschedulePreview(original, '05:59').withinHours, false);
  assert.equal(reschedulePreview(original, '21:00').withinHours, true);
  assert.equal(reschedulePreview(original, '21:01').withinHours, false);
  for (const value of ['', '24:00', '07:60', '07:45:30']) assert.equal(reschedulePreview(original, value), null);
});

test('extension keeps start and accepts additional time without shortening the paid duration', () => {
  const original = { startAt: '2030-01-02T00:00:00Z', endAt: '2030-01-02T01:00:00Z' };
  assert.deepEqual(reschedulePreview(original, '07:00', '09:00'), {
    startAt: '2030-01-02T00:00:00.000Z', endAt: '2030-01-02T02:00:00.000Z', withinHours: true,
  });
  for (const end of ['07:30', '06:00', '24:00', '']) assert.equal(reschedulePreview(original, '07:00', end), null);
  assert.equal(reschedulePreview(original, '22:00', '23:00').withinHours, true);
  assert.equal(reschedulePreview(original, '22:00', '23:01').withinHours, false);
});

const now = Date.parse('2026-12-04T11:00:00Z');
const booking = { id: 1, bookingCode: 'TEST', guestName: 'Khách thử', guestPhone: '0900000001', courtName: 'Sân 4', totalAmount: 120000,
  status: 'CONFIRMED', startAt: '2026-12-04T12:00:00Z', endAt: '2026-12-04T14:00:00Z', lateArrivalGraceMinutes: 30 };

test('check-in opens exactly fifteen minutes before the reservation for confirmed and legacy arrived bookings', () => {
  const earliest = Date.parse(booking.startAt) - 15 * 60_000;
  for (const status of ['CONFIRMED', 'ARRIVED']) {
    const actionAt = time => bookingActions({ ...booking, status }, { isAdmin: true }, time).find(a => a.key === 'checkIn');
    assert.equal(actionAt(earliest - 1).disabled, true);
    assert.equal(actionAt(earliest).disabled, false);
    assert.equal(actionAt(earliest + 1).disabled, false);
    assert.equal(actionAt(Date.parse(booking.startAt)).disabled, false);
    assert.ok(actionAt(earliest - 1).hint.startsWith('Nhận sân từ '));
    assert.equal(actionAt(earliest).hint, '');
  }
});

test('only check-in after the scheduled minute requires a reason', () => {
  assert.equal(needsLifecycleReason(booking, 'checkIn', null, now), false);
  assert.equal(needsLifecycleReason(booking, 'checkIn', null, Date.parse(booking.startAt) + 59_000), false);
  assert.equal(needsLifecycleReason(booking, 'checkIn', null, Date.parse(booking.startAt) + 60_000), true);
  assert.equal(needsLifecycleReason({ ...booking, startAt: '2026-12-04T10:00:00Z' }, 'checkIn', null, now), true);
  assert.equal(needsLifecycleReason({ ...booking, status: 'NO_SHOW' }, 'restore', null, now), true);
});

test('returning court never requires a reason, including early return', () => {
  assert.equal(needsLifecycleReason(booking, 'complete', null, now), false);
  assert.equal(needsLifecycleReason(booking, 'complete', null, Date.parse('2026-12-04T15:00:00Z')), false);
});

test('legacy arrived bookings share the waiting group and label without a separate arrival stage', () => {
  assert.equal(bookingStatusLabel('ARRIVED'), 'Chưa nhận sân');
  assert.equal(bookingStatusLabel('CONFIRMED'), 'Chưa nhận sân');
  assert.deepEqual(bookingGroups.find(([key]) => key === 'waiting')[2], ['CONFIRMED', 'ARRIVED']);
  assert.equal(bookingGroups.some(([key]) => key === 'arrived'), false);
  assert.ok(bookingGroups.find(([key]) => key === 'active')[2].includes('ARRIVED'));
  assert.ok(!bookingGroups.find(([key]) => key === 'active')[2].includes('COMPLETED'));
});

async function loadPanel() {
  let source = await readFile(new URL('./BookingOperationsPanel.jsx', import.meta.url), 'utf8');
  source = source.replace("import { createPortal } from 'react-dom';", 'const createPortal = children => children;')
    .replace("import './BookingOperationsPanel.css';", '')
    .replace("from 'react'", `from '${import.meta.resolve('react')}'`)
    .replace("from '../../shared/api/apiClient'", `from '${new URL('../../shared/api/apiClient.js', import.meta.url)}'`)
    .replace("from '../../shared/utils/format'", `from '${new URL('../../shared/utils/format.js', import.meta.url)}'`)
    .replace("from './bookingLifecycle'", `from '${new URL('./bookingLifecycle.js', import.meta.url)}'`);
  source = source.replace("from './bookingActions'", `from '${new URL('./bookingActions.js', import.meta.url)}'`);
  source = source.replace("from '../../shared/utils/recordSearch'", `from '${new URL('../../shared/utils/recordSearch.js', import.meta.url)}'`);
  const result = await transformWithEsbuild(source, 'BookingOperationsPanel.jsx', { loader: 'jsx', jsx: 'automatic' });
  const code = result.code.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  const module = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return Object.assign(module.default, { ActionMenu: module.BookingActionMenu, Times: module.BookingTimes,
    RecordingTime: module.LifecycleRecordingTime, ReasonField: module.BookingReasonField, Settlement: module.BookingSettlement, GroupFilter: module.BookingGroupFilter, Navigation: module.BookingDialogNavigation });
}

test('arriving an hour early renders waiting status and cannot immediately receive the court', async () => {
  const Panel = await loadPanel();
  const html = renderToStaticMarkup(React.createElement(Panel.ActionMenu, { booking: { ...booking, status: 'ARRIVED', startAt: new Date(Date.now() + 60 * 60_000).toISOString() }, onSelect: () => {}, isAdmin: true }));
  assert.match(html, /<button[^>]*disabled=""[^>]*>Nhận sân<\/button>/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Không đến<\/button>/);
});

test('a customer currently playing can return the court before the reserved end', async () => {
  const Panel = await loadPanel();
  const html = renderToStaticMarkup(React.createElement(Panel.ActionMenu, { booking: { ...booking, status: 'CHECKED_IN', endAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString() }, onSelect: () => {} }));
  assert.match(html, /<button[^>]*>Trả sân<\/button>/);
  assert.doesNotMatch(html, /<button[^>]*disabled[^>]*>Trả sân<\/button>/);
  assert.match(html, />Đổi giờ<\/button>/);
});

test('admin and staff can reschedule before check-in, including arrived customers', async () => {
  const Panel = await loadPanel();
  for (const status of ['CONFIRMED', 'ARRIVED']) for (const isAdmin of [true, false]) {
    const html = renderToStaticMarkup(React.createElement(Panel.ActionMenu, { booking: { ...booking, status }, onSelect: () => {}, isAdmin }));
    assert.match(html, /<button[^>]*>Đổi giờ<\/button>/);
  }
});

test('the overview has exactly four columns and only the schedule opens a dialog', async () => {
  const Panel = await loadPanel();
  const html = renderToStaticMarkup(React.createElement(Panel, { bookings: [booking], onAction: async () => {}, onCancel: async () => {}, isAdmin: true }));
  assert.equal((html.match(/<th>/g) || []).length, 4);
  assert.doesNotMatch(html, /<th>Thao tác<\/th>|>Nhận sân<\/button>|>Đổi giờ<\/button>|>Hủy phiếu<\/button>/);
  assert.match(html, /aria-haspopup="dialog"/);
  assert.match(html, /Mở chi tiết phiếu TEST, Sân 4/);
});

test('actions preserve role and status permissions inside the dialog', () => {
  const keys = (status, options = {}) => bookingActions({ ...booking, status }, options, now).map(item => item.key);
  assert.deepEqual(keys('CONFIRMED'), ['checkIn', 'reschedule']);
  assert.deepEqual(keys('CHECKED_IN', { isAdmin: true, canCancel: true }), ['complete', 'reschedule']);
  assert.deepEqual(keys('ARRIVED', { isAdmin: true, canCancel: true }), ['checkIn', 'reschedule', 'noShow', 'cancel']);
  assert.deepEqual(keys('NO_SHOW'), []);
  assert.deepEqual(keys('NO_SHOW', { isAdmin: true }), ['restore']);
  for (const status of ['COMPLETED', 'CANCELLED', 'EXPIRED']) assert.deepEqual(keys(status, { isAdmin: true, canCancel: true }), []);
  assert.equal(bookingActions(booking, { isAdmin: true }, now).find(item => item.key === 'noShow').disabled, true);
});

test('recording timestamps are shown in details while the outer table stays compact', async () => {
  const Panel = await loadPanel();
  const data = { ...booking, arrivedAt: booking.startAt, arrivalRecordedAt: booking.startAt };
  const overview = renderToStaticMarkup(React.createElement(Panel.Times, { booking: data }));
  const details = renderToStaticMarkup(React.createElement(Panel.Times, { booking: data, recorded: true }));
  assert.doesNotMatch(overview, /Ghi nhận:/);
  assert.match(details, /Ghi nhận:/);
});


test('neither admin nor staff sees an arrival action for any booking state', async () => {
  const Panel = await loadPanel();
  for (const status of ['CONFIRMED', 'ARRIVED', 'CHECKED_IN', 'NO_SHOW', 'COMPLETED']) for (const isAdmin of [true, false]) {
    const html = renderToStaticMarkup(React.createElement(Panel.ActionMenu, { booking: { ...booking, status }, isAdmin, canCancel: isAdmin, onSelect: () => {} }));
    assert.doesNotMatch(html, /Khách đã đến|Sửa thành đã đến/);
    assert.equal(bookingActions({ ...booking, status }, { isAdmin }).some(action => action.key === 'arrive'), false);
  }
});

test('legacy arrival timestamps remain in details, but new check-in does not show a duplicate arrival time', async () => {
  const Panel = await loadPanel();
  const checkedIn = { ...booking, arrivedAt: booking.startAt, arrivalRecordedAt: booking.startAt, checkedInAt: booking.startAt, checkInRecordedAt: booking.startAt };
  const html = renderToStaticMarkup(React.createElement(Panel.Times, { booking: checkedIn, recorded: true }));
  assert.match(html, /Nhận sân:/); assert.doesNotMatch(html, /Đến/);
});

test('time display uses HH:mm in Vietnam and contains no editable date/time input', async () => {
  assert.equal(lifecycleClock('2026-12-05T12:39:00Z'), '19:39');
  const Panel = await loadPanel();
  for (const action of ['checkIn', 'complete']) {
    const html = renderToStaticMarkup(React.createElement(Panel.RecordingTime, { now: Date.parse('2026-12-05T12:39:00Z'), action }));
    assert.match(html, />19:39<\/time>/); assert.doesNotMatch(html, /<input|<select/);
    assert.match(html, /Tự động ghi nhận/);
  }
});

test('reason input is absent on time and on checkout, required only for late check-in', async () => {
  const Panel = await loadPanel();
  const render = (action, required) => renderToStaticMarkup(React.createElement(Panel.ReasonField, { action, required, reason: '', onChange: () => {} }));
  assert.equal(render('checkIn', false), ''); assert.equal(render('complete', true), '');
  assert.match(render('checkIn', true), /textarea[^>]*required/);
  assert.match(render('checkIn', true), /khách đến trễ, nhân viên quên bấm/);
  assert.match(render('cancel', true), /Lý do hủy phiếu/);
});


test('booking groups use one labelled dropdown with accurate live counts', async () => {
  const Panel = await loadPanel();
  const data = ['CONFIRMED', 'ARRIVED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW', 'CANCELLED'].map((status, id) => ({ ...booking, id, status }));
  const html = renderToStaticMarkup(React.createElement(Panel.GroupFilter, { bookings: data, value: 'waiting', onChange: () => {} }));
  assert.equal((html.match(/<select/g) || []).length, 1);
  assert.equal((html.match(/<option/g) || []).length, bookingGroups.length);
  assert.match(html, /Chưa nhận sân \(2\)/);
  assert.match(html, /Đang phục vụ \(3\)/);
  assert.match(html, /Tất cả \(6\)/);
  assert.match(html, /Hiển thị <b>2<\/b> \/ 6 phiếu/);
  assert.doesNotMatch(html, /<button/);
});

test('history is a separate navigation section and absent from mutation actions', async () => {
  const Panel = await loadPanel();
  for (const status of ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED']) {
    assert.equal(bookingActions({ ...booking, status }, { isAdmin: true }).some(action => action.key === 'history'), false);
  }
  const html = renderToStaticMarkup(React.createElement(Panel.Navigation, { action: 'history', onSelect: () => {} }));
  assert.match(html, /aria-label="Thông tin và lịch sử phiếu"/);
  assert.match(html, /aria-pressed="true"[^>]*>Lịch sử<\/button>/);
  assert.match(html, />Chi tiết phiếu<\/button>/);
  assert.equal(renderToStaticMarkup(React.createElement(Panel.Navigation, { action: 'checkIn', onSelect: () => {} })), '');
});


test('automatic completion is labelled as scheduled and does not invent an actual return', async () => {
  const Panel = await loadPanel();
  const completed = { ...booking, status: 'COMPLETED', completionRecordedAt: booking.endAt, completedAt: null };
  const html = renderToStaticMarkup(React.createElement(Panel.Times, { booking: completed, recorded: true }));
  assert.match(html, /Tự kết thúc theo lịch/); assert.doesNotMatch(html, /Trả sân:/);
  const manual = renderToStaticMarkup(React.createElement(Panel.Times, { booking: { ...completed, completedAt: booking.endAt } }));
  assert.match(manual, /Trả sân:/); assert.doesNotMatch(manual, /Tự kết thúc theo lịch/);
});
