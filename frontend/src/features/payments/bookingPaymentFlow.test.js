import test from 'node:test';
import assert from 'node:assert/strict';
import { createBookingCheckoutLoader, queuePaymentSuccess, consumePaymentSuccess } from './bookingPaymentFlow.js';

const now = 1_000_000;
const hold = { bookingCode: 'PZ1', status: 'HOLD', holdExpiresAt: new Date(now + 60_000).toISOString() };
const pending = { paymentId: 1, purpose: 'DEPOSIT', provider: 'PAYOS', status: 'PENDING', qrCode: 'qr-one', expiresAt: hold.holdExpiresAt };
const succeeded = { ...pending, status: 'SUCCEEDED' };
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const storage = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
};
function setup(overrides = {}) {
  const calls = [];
  const loader = createBookingCheckoutLoader({
    getBooking: async () => { calls.push('booking'); return hold; },
    listPayments: async () => { calls.push('list'); return [pending]; },
    createPayment: async () => { calls.push('create'); return pending; },
    getPayment: async () => { calls.push('sync'); return pending; },
    warmQr: () => { calls.push('qr'); },
    now: () => now,
    ...overrides,
  });
  return { loader, calls };
}

test('combined checkout obtains booking and QR in one call without the old list/create waterfall', async () => {
  const checkoutCalls = [];
  const { loader, calls } = setup({ checkout: async (code, token) => {
    checkoutCalls.push({ code, token });
    return { booking: hold, payment: pending };
  } });
  assert.deepEqual(await loader.load('PZ1', 'token'), { booking: hold, payment: pending });
  assert.deepEqual(checkoutCalls, [{ code: 'PZ1', token: 'token' }]);
  assert.deepEqual(calls, ['qr']);
});

test('a combined checkout is deduplicated and cancelled redirects do not call it', async () => {
  const ready = deferred();
  let requests = 0;
  const { loader } = setup({ checkout: () => { requests++; return ready.promise; } });
  const first = loader.load('PZ1', 'token');
  const second = loader.load('PZ1', 'token');
  assert.equal(first, second);
  ready.resolve({ booking: hold, payment: pending });
  await first;
  await loader.load('PZ1', 'token', { cancelled: true });
  assert.equal(requests, 1);
});

test('older backend deployments fall back only when the new route does not exist', async () => {
  const missing = Object.assign(new Error('not found'), { status: 404 });
  const { loader, calls } = setup({ checkout: async () => { throw missing; } });
  assert.equal((await loader.load('PZ1', 'token')).payment, pending);
  assert.equal(calls.includes('list'), true);
  for (const error of [Object.assign(new Error('denied'), { status: 403 }),
    Object.assign(new Error('missing booking'), { status: 404, code: 'BOOKING_NOT_FOUND' }),
    Object.assign(new Error('gateway'), { status: 502 })]) {
    const failed = setup({ checkout: async () => { throw error; } });
    await assert.rejects(failed.loader.load('PZ1', 'token'), error);
    assert.deepEqual(failed.calls, []);
  }
});

test('existing QR loads using two parallel reads, without waiting for a payOS status sync', async () => {
  const booking = deferred();
  const list = deferred();
  const started = [];
  const { loader, calls } = setup({
    getBooking: () => { started.push('booking'); return booking.promise; },
    listPayments: () => { started.push('list'); return list.promise; },
  });
  const loading = loader.load('PZ1', 'token');
  assert.deepEqual(started, ['booking', 'list']);
  booking.resolve(hold);
  list.resolve([pending]);
  assert.deepEqual(await loading, { booking: hold, payment: pending });
  assert.deepEqual(calls, ['qr']);
});

test('a newly created booking reaches QR without fetching the booking again', async () => {
  const { loader, calls } = setup({ listPayments: async () => { calls.push('list'); return []; } });
  loader.remember(hold, 'token');
  assert.equal((await loader.load('PZ1', 'token')).payment, pending);
  assert.deepEqual(calls, ['list', 'create', 'qr']);
});

test('StrictMode or simultaneous mounts share one checkout request and one payment creation', async () => {
  const list = deferred();
  const { loader, calls } = setup({ listPayments: () => { calls.push('list'); return list.promise; } });
  const first = loader.load('PZ1', 'token');
  const second = loader.load('PZ1', 'token');
  assert.equal(first, second);
  list.resolve([]);
  await Promise.all([first, second]);
  assert.equal(calls.filter(call => call === 'create').length, 1);
});

test('received or review-required deposits never create another charge', async () => {
  for (const status of ['SUCCEEDED', 'REVIEW_REQUIRED']) {
    const payment = { ...pending, status };
    const { loader, calls } = setup({ listPayments: async () => [payment] });
    assert.equal((await loader.load('PZ1', 'token')).payment.status, status);
    assert.equal(calls.includes('create'), false);
  }
});

test('expired holds and already confirmed bookings do not create or display a pending QR', async () => {
  for (const booking of [{ ...hold, holdExpiresAt: new Date(now - 1).toISOString() }, { ...hold, status: 'CONFIRMED' }]) {
    const { loader, calls } = setup({ getBooking: async () => booking });
    assert.equal((await loader.load('PZ1', 'token')).payment, null);
    assert.equal(calls.includes('create'), false);
    assert.equal(calls.includes('qr'), false);
  }
});

test('cancel redirects never start a payment', async () => {
  const { loader, calls } = setup();
  assert.equal((await loader.load('PZ1', 'token', { cancelled: true })).payment, null);
  assert.deepEqual(calls, ['booking']);
});

test('old handoff data and a different access token require a fresh booking read', async () => {
  for (const differentToken of [true, false]) {
    let clock = now;
    const { loader, calls } = setup({ now: () => clock });
    loader.remember(hold, 'token');
    if (!differentToken) clock += 30_001;
    await loader.load('PZ1', differentToken ? 'another-token' : 'token');
    assert.equal(calls.includes('booking'), true);
  }
});

test('missing PAYOS QR data is fetched, while expired pending payments are not reused', async () => {
  const missing = setup({ listPayments: async () => [{ ...pending, qrCode: null }] });
  await missing.loader.load('PZ1', 'token');
  assert.equal(missing.calls.includes('sync'), true);
  const expired = setup({ listPayments: async () => [{ ...pending, expiresAt: new Date(now - 1).toISOString() }] });
  await expired.loader.load('PZ1', 'token');
  assert.equal(expired.calls.includes('create'), true);
});

test('QR preparation does not delay returning checkout data', async () => {
  const render = deferred();
  const { loader } = setup({ warmQr: () => render.promise });
  assert.equal((await loader.load('PZ1', 'token')).payment, pending);
  render.resolve('image');
});

test('repeated success callbacks and receipt reloads show completion only once per transaction', () => {
  const saved = storage();
  const booking = { status: 'CONFIRMED' };
  queuePaymentSuccess('PZ1', succeeded, saved);
  queuePaymentSuccess('PZ1', succeeded, saved);
  assert.equal(consumePaymentSuccess('PZ1', succeeded, booking, saved), true);
  queuePaymentSuccess('PZ1', succeeded, saved);
  assert.equal(consumePaymentSuccess('PZ1', succeeded, booking, saved), false);
  assert.equal(consumePaymentSuccess('PZ1', succeeded, booking, saved), false);
});

test('completion requires both server-confirmed payment and booking, with matching transaction', () => {
  const saved = storage();
  queuePaymentSuccess('PZ1', succeeded, saved);
  assert.equal(consumePaymentSuccess('PZ1', pending, { status: 'CONFIRMED' }, saved), false);
  assert.equal(consumePaymentSuccess('PZ1', succeeded, { status: 'HOLD' }, saved), false);
  assert.equal(consumePaymentSuccess('PZ1', succeeded, { status: 'CANCELLED' }, saved), false);
  assert.equal(consumePaymentSuccess('PZ1', { ...succeeded, paymentId: 2 }, { status: 'CONFIRMED' }, saved), false);
  assert.equal(consumePaymentSuccess('PZ1', succeeded, { status: 'CHECKED_IN' }, saved), true);
});
