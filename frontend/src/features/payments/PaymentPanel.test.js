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
