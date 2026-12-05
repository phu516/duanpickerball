import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import { bookingGroups, bookingStatusLabel, needsLifecycleReason, bookingStartTime, reschedulePreview } from './bookingLifecycle.js';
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

const now = Date.parse('2026-12-04T11:00:00Z');
const booking = { id: 1, bookingCode: 'TEST', guestName: 'Khách thử', guestPhone: '0900000001', courtName: 'Sân 4', totalAmount: 120000,
  status: 'CONFIRMED', startAt: '2026-12-04T12:00:00Z', endAt: '2026-12-04T14:00:00Z', lateArrivalGraceMinutes: 30 };

test('early arrival is allowed without a reason, but late/backdated/corrected events need one', () => {
  assert.equal(needsLifecycleReason(booking, 'arrive', null, now), false);
  assert.equal(needsLifecycleReason(booking, 'arrive', '2026-12-04T10:40:00Z', now), true);
  assert.equal(needsLifecycleReason({ ...booking, startAt: '2026-12-04T10:00:00Z' }, 'checkIn', null, now), true);
  assert.equal(needsLifecycleReason({ ...booking, status: 'NO_SHOW' }, 'arrive', null, now), true);
});

test('early return requires a reason and ordinary completion after the booked end does not', () => {
  assert.equal(needsLifecycleReason(booking, 'complete', null, now), true);
  assert.equal(needsLifecycleReason(booking, 'complete', null, Date.parse('2026-12-04T15:00:00Z')), false);
});

test('arrived customers stay in an active waiting group separate from playing and returned customers', () => {
  assert.equal(bookingStatusLabel('ARRIVED'), 'Đã đến – chờ sân');
  assert.ok(bookingGroups.find(([key]) => key === 'arrived')[2].includes('ARRIVED'));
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
  const result = await transformWithEsbuild(source, 'BookingOperationsPanel.jsx', { loader: 'jsx', jsx: 'automatic' });
  const code = result.code.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  const module = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return Object.assign(module.default, { ActionMenu: module.BookingActionMenu, Times: module.BookingTimes });
}

test('arriving an hour early renders waiting status and cannot immediately receive the court', async () => {
  const Panel = await loadPanel();
  const html = renderToStaticMarkup(React.createElement(Panel.ActionMenu, { booking: { ...booking, status: 'ARRIVED', startAt: new Date(Date.now() + 60 * 60_000).toISOString() }, onSelect: () => {}, isAdmin: true }));
  assert.match(html, /<button[^>]*disabled=""[^>]*>Nhận sân<\/button>/);
  assert.doesNotMatch(html, /<button[^>]*>Không đến<\/button>/);
});

test('a customer currently playing can return the court before the reserved end', async () => {
  const Panel = await loadPanel();
  const html = renderToStaticMarkup(React.createElement(Panel.ActionMenu, { booking: { ...booking, status: 'CHECKED_IN', endAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString() }, onSelect: () => {} }));
  assert.match(html, /<button[^>]*>Trả sân<\/button>/);
  assert.doesNotMatch(html, /<button[^>]*disabled[^>]*>Trả sân<\/button>/);
  assert.doesNotMatch(html, />Đổi giờ<\/button>/);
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
  assert.deepEqual(keys('CONFIRMED'), ['arrive', 'checkIn', 'reschedule', 'history']);
  assert.deepEqual(keys('CHECKED_IN', { isAdmin: true, canCancel: true }), ['complete', 'history']);
  assert.deepEqual(keys('ARRIVED', { isAdmin: true, canCancel: true }), ['checkIn', 'reschedule', 'history', 'cancel']);
  assert.deepEqual(keys('NO_SHOW'), ['history']);
  assert.deepEqual(keys('NO_SHOW', { isAdmin: true }), ['arrive', 'history']);
  for (const status of ['COMPLETED', 'CANCELLED', 'EXPIRED']) assert.deepEqual(keys(status, { isAdmin: true, canCancel: true }), ['history']);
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
