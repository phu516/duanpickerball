import test from 'node:test';
import assert from 'node:assert/strict';
import { createPaymentQrCache, paymentQr } from './paymentQr.js';

const payment = { paymentId: 1, provider: 'PAYOS', status: 'PENDING', qrCode: 'qr-for-transaction-one', expiresAt: '2099-01-01T00:00:00Z' };

test('concurrent renders and reopening use one cached image', async () => {
  let renders = 0;
  const cache = createPaymentQrCache(async payload => { renders++; return `image:${payload}`; });
  const first = cache.prepare(payment);
  const second = cache.prepare(payment);
  assert.equal(first, second);
  assert.equal(await first, 'image:qr-for-transaction-one');
  assert.equal(cache.get(payment), await cache.prepare(payment));
  assert.equal(renders, 1);
});

test('changing the transaction or QR payload never displays the previous image', async () => {
  const cache = createPaymentQrCache(async payload => `image:${payload}`);
  await cache.prepare(payment);
  assert.equal(cache.get({ ...payment, paymentId: 2 }), '');
  assert.equal(cache.get({ ...payment, qrCode: 'different-amount-and-reference' }), '');
});

test('expired, settled and review-required payments do not return a cached QR', async () => {
  const cache = createPaymentQrCache(async () => 'image');
  await cache.prepare(payment);
  for (const changed of [
    { ...payment, expiresAt: '2000-01-01T00:00:00Z' },
    { ...payment, status: 'SUCCEEDED' },
    { ...payment, status: 'REVIEW_REQUIRED' },
  ]) {
    assert.equal(cache.get(changed), '');
    assert.equal(await cache.prepare(changed), '');
  }
});

test('QR rendering failures can be retried', async () => {
  let renders = 0;
  const cache = createPaymentQrCache(async () => {
    if (++renders === 1) throw new Error('render failed');
    return 'retried-image';
  });
  await assert.rejects(cache.prepare(payment), /render failed/);
  assert.equal(await cache.prepare(payment), 'retried-image');
});

test('the image cache stays bounded', async () => {
  const cache = createPaymentQrCache(async () => 'image', 2);
  await cache.prepare(payment);
  await cache.prepare({ ...payment, paymentId: 2 });
  await cache.prepare({ ...payment, paymentId: 3 });
  assert.equal(cache.get(payment), '');
});

test('the installed QR renderer produces a PNG for the payment payload', async () => {
  assert.match(await paymentQr.prepare(payment), /^data:image\/png;base64,/);
});
