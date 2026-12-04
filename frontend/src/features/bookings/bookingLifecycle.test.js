import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import { bookingGroups, bookingStatusLabel, needsLifecycleReason } from './bookingLifecycle.js';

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
  const result = await transformWithEsbuild(source, 'BookingOperationsPanel.jsx', { loader: 'jsx', jsx: 'automatic' });
  const code = result.code.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}

test('arriving an hour early renders waiting status and cannot immediately receive the court', async () => {
  const Panel = await loadPanel();
  const html = renderToStaticMarkup(React.createElement(Panel, { bookings: [{ ...booking, status: 'ARRIVED', startAt: new Date(Date.now() + 60 * 60_000).toISOString() }], onAction: async () => {}, isAdmin: true }));
  assert.match(html, /Đã đến – chờ sân/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Nhận sân<\/button>/);
  assert.doesNotMatch(html, /<button[^>]*>Không đến<\/button>/);
});

test('a customer currently playing can return the court before the reserved end', async () => {
  const Panel = await loadPanel();
  const html = renderToStaticMarkup(React.createElement(Panel, { bookings: [{ ...booking, status: 'CHECKED_IN', endAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString() }], onAction: async () => {} }));
  assert.match(html, /<button[^>]*>Trả sân \/ Hoàn tất<\/button>/);
  assert.doesNotMatch(html, /<button[^>]*disabled[^>]*>Trả sân \/ Hoàn tất<\/button>/);
});
