import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingProofs, checkoutRequest, rememberOrderCheckout, getOrderCheckout, clearOrderCheckout } from './orderCheckout.js';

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
