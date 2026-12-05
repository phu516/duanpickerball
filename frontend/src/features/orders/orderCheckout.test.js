import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingProofs, checkoutRequest, rememberOrderCheckout, getOrderCheckout, clearOrderCheckout, loadCheckoutContext } from './orderCheckout.js';

test('a transient context 500 is retried once and restores the customer and court', async () => {
  let calls = 0;
  const context = { name: 'Khách thử', phone: '0900000001', bookings: [{ bookingCode: 'PZ123' }] };
  const proofs = [{ code: 'PZ123', token: 'proof' }];
  const result = await loadCheckoutContext(async request => {
    assert.equal(request, proofs);
    if (++calls === 1) throw Object.assign(new Error('500'), { status: 500 });
    return context;
  }, proofs);
  assert.equal(result, context); assert.equal(calls, 2);
});

test('persistent context failures stop after two reads and allow a manual retry', async () => {
  let calls = 0;
  await assert.rejects(loadCheckoutContext(async () => {
    calls++; throw Object.assign(new Error('offline'), { code: 'NETWORK_ERROR' });
  }, []), /offline/);
  assert.equal(calls, 2);
});

test('context validation and authorization failures are not replayed', async () => {
  for (const status of [400, 401, 403]) {
    let calls = 0;
    await assert.rejects(loadCheckoutContext(async () => { calls++; throw Object.assign(new Error('denied'), { status }); }, []));
    assert.equal(calls, 1);
  }
});

const values = new Map([['picklezone.booking.PZABC123', 'booking-token'], ['picklezone.order.DH123', 'order-token'], ['picklezone.booking.payment-success.PZABC123', 'true']]);
const storage = { get length() { return values.size; }, key: index => [...values.keys()][index], getItem: key => values.get(key) ?? null };
const form = { name: ' Khách thử ', phone: '0901234567', email: '', bookingCode: 'PZABC123', deliveryAddress: ' Địa chỉ nhà ' };

test('court checkout uses saved access proof and never sends a home address', () => {
  const request = checkoutRequest(form, 'onsite', storage);
  assert.equal(request.fulfillmentMethod, 'COURT_DELIVERY');
  assert.equal(request.bookingToken, 'booking-token');
  assert.equal(request.deliveryAddress, null);
  assert.equal(request.name, 'Khách thử');
});
test('home delivery drops the court code and its access token', () => {
  const request = checkoutRequest(form, 'home', storage);
  assert.equal(request.fulfillmentMethod, 'HOME_DELIVERY');
  assert.equal(request.deliveryAddress, 'Địa chỉ nhà');
  assert.equal(request.bookingCode, null); assert.equal(request.bookingToken, null);
});
test('counter pickup works without a playing booking or a delivery address', () => {
  for (const bookingCode of ['', 'PICKUP']) {
    const request = checkoutRequest({ ...form, bookingCode }, 'onsite', storage);
    assert.equal(request.fulfillmentMethod, 'STORE_PICKUP');
    assert.equal(request.bookingCode, null); assert.equal(request.bookingToken, null); assert.equal(request.deliveryAddress, null);
  }
});
test('discovery sends only saved booking tokens, excluding order tokens and success flags', () => {
  assert.deepEqual(bookingProofs(storage), [{ code: 'PZABC123', token: 'booking-token' }]);
});
test('the order page receives the prepared payment without requesting another payment', () => {
  const response = { order: { orderCode: 'DH123' }, payment: { paymentId: 42, qrCode: 'qr' } };
  rememberOrderCheckout(response);
  assert.equal(getOrderCheckout('DH123'), response);
  clearOrderCheckout('DH123');
  assert.equal(getOrderCheckout('DH123'), undefined);
});
