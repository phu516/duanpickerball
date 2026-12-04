import test from 'node:test';
import assert from 'node:assert/strict';
import { createBookingSync } from './bookingSync.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('one check-in immediately applies the saved booking without another list request', async () => {
  const sync = createBookingSync();
  let rows = [{ id: 1, status: 'CONFIRMED' }];
  await sync.update(1, async () => ({ id: 1, status: 'CHECKED_IN' }), saved => {
    rows = rows.map(row => row.id === saved.id ? saved : row);
  });
  assert.equal(rows[0].status, 'CHECKED_IN');
});

test('double click sends only one check-in while the first request is pending', async () => {
  const sync = createBookingSync();
  const save = deferred();
  let requests = 0;
  const request = () => { requests++; return save.promise; };
  const first = sync.update(1, request, () => {});
  assert.equal(sync.isPending(1), true);
  await sync.update(1, request, () => {});
  assert.equal(requests, 1);
  save.resolve({ id: 1, status: 'CHECKED_IN' });
  await first;
  assert.equal(sync.isPending(1), false);
});

test('a slow list response started before check-in cannot restore the old status', async () => {
  const sync = createBookingSync();
  const list = deferred();
  let rows = [{ id: 1, status: 'CONFIRMED' }];
  const loading = sync.load(() => list.promise, result => { rows = result; });
  await sync.update(1, async () => ({ id: 1, status: 'CHECKED_IN' }), saved => { rows = [saved]; });
  list.resolve([{ id: 1, status: 'CONFIRMED' }]);
  await loading;
  assert.equal(rows[0].status, 'CHECKED_IN');
  await sync.load(async () => [{ id: 1, status: 'COMPLETED' }], result => { rows = result; });
  assert.equal(rows[0].status, 'COMPLETED');
});

test('a poll started during check-in cannot overwrite its result either', async () => {
  const sync = createBookingSync();
  const save = deferred();
  const poll = deferred();
  let status = 'CONFIRMED';
  const saving = sync.update(1, () => save.promise, saved => { status = saved.status; });
  const loading = sync.load(() => poll.promise, rows => { status = rows[0].status; });
  save.resolve({ id: 1, status: 'CHECKED_IN' });
  await saving;
  poll.resolve([{ id: 1, status: 'CONFIRMED' }]);
  await loading;
  assert.equal(status, 'CHECKED_IN');
});

test('a failed check-in releases the button and lets the caller display the error and retry', async () => {
  const sync = createBookingSync();
  const failure = new Error('Quá thời gian đến trễ cho phép');
  await assert.rejects(sync.update(1, async () => { throw failure; }, () => assert.fail()), failure);
  assert.equal(sync.isPending(1), false);
  let status;
  await sync.update(1, async () => ({ id: 1, status: 'CHECKED_IN' }), saved => { status = saved.status; });
  assert.equal(status, 'CHECKED_IN');
});

test('overlapping refresh and poll keep the newest list response', async () => {
  const sync = createBookingSync();
  const oldList = deferred();
  let status;
  const loading = sync.load(() => oldList.promise, rows => { status = rows[0].status; });
  await sync.load(async () => [{ id: 1, status: 'CHECKED_IN' }], rows => { status = rows[0].status; });
  oldList.resolve([{ id: 1, status: 'CONFIRMED' }]);
  await loading;
  assert.equal(status, 'CHECKED_IN');
});
