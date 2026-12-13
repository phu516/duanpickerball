import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithEsbuild } from 'vite';

// Render the actual component without a browser. Flatten only the portal so
// its dialog content can be inspected by the server renderer.
async function loadPanel() {
  let source = await readFile(new URL('./PaymentPanel.jsx', import.meta.url), 'utf8');
  source = source.replace("import { createPortal } from 'react-dom';", 'const createPortal = children => children;')
    .replace("import './PaymentPanel.css';", '')
    .replace("from 'react'", `from '${import.meta.resolve('react')}'`)
    .replace("from './paymentQr'", `from '${new URL('./paymentQr.js', import.meta.url)}'`)
    .replace("import { paymentApi } from './api/paymentApi';", 'const paymentApi = { bankLinks: () => Promise.resolve([]) };')
    .replace("from './mobileBank'", `from '${new URL('./mobileBank.js', import.meta.url)}'`)
    .replace("from '../../shared/utils/format'", `from '${new URL('../../shared/utils/format.js', import.meta.url)}'`);
  const transformed = await transformWithEsbuild(source, 'PaymentPanel.jsx', { loader: 'jsx', jsx: 'automatic' });
  const code = transformed.code.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}

test('checkout suppresses its success dialog; only the receipt renders one Hoàn tất button', async () => {
  const PaymentPanel = await loadPanel();
  const payment = { paymentId: 10, status: 'SUCCEEDED', amount: 120000, provider: 'PAYOS' };
  const originalDocument = globalThis.document;
  globalThis.document = { body: {} };
  try {
    const checkout = renderToStaticMarkup(React.createElement(PaymentPanel, { payment, modal: true, isOpen: true, showSuccess: false }));
    assert.equal(checkout, '');
    const receipt = renderToStaticMarkup(React.createElement(PaymentPanel, { payment, modal: true, isOpen: true }));
    assert.equal([...receipt.matchAll(/>Hoàn tất</g)].length, 1);
    assert.match(receipt, /Thanh toán thành công!/);
    assert.match(receipt, /#10/);
    const closed = renderToStaticMarkup(React.createElement(PaymentPanel, { payment, modal: true, isOpen: false }));
    assert.equal(closed, '');
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('phone checkout shows bank selection without rendering QR or hosted QR fallback', async () => {
  const PaymentPanel = await loadPanel();
  const originalWindow = globalThis.window;
  globalThis.window = { navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' } };
  try {
    const payment = { paymentId: 21, status: 'PENDING', provider: 'ZALOPAY', amount: 36000,
      qrCode: 'qr-data', paymentUrl: 'https://example.com/checkout', expiresAt: '2099-01-01T00:00:00Z' };
    const html = renderToStaticMarkup(React.createElement(PaymentPanel, { payment, token: 'guest-token' }));
    assert.match(html, /Chọn ngân hàng/);
    assert.doesNotMatch(html, /Mã QR|Đang chuẩn bị mã QR|payment-qr|example.com\/checkout/);
    const oldPayos = renderToStaticMarkup(React.createElement(PaymentPanel, { payment: { ...payment, provider: 'PAYOS' } }));
    assert.match(oldPayos, /Giao dịch này đã được tạo bằng QR trước đó/);
    assert.doesNotMatch(oldPayos, /payment-qr|Quét mã QR/);
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test('desktop checkout retains the QR payment view', async () => {
  const PaymentPanel = await loadPanel();
  const originalWindow = globalThis.window;
  delete globalThis.window;
  try {
    const payment = { paymentId: 22, status: 'PENDING', provider: 'PAYOS', amount: 36000,
      qrCode: 'qr-data', expiresAt: '2099-01-01T00:00:00Z' };
    const html = renderToStaticMarkup(React.createElement(PaymentPanel, { payment }));
    assert.match(html, /Quét mã QR/);
  } finally {
    if (originalWindow !== undefined) globalThis.window = originalWindow;
  }
});
