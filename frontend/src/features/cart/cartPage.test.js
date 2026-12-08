import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformWithEsbuild } from 'vite';

async function renderCart(state = {}) {
  let source = await readFile(new URL('./pages/CartPage.jsx', import.meta.url), 'utf8');
  source = source.replace("import './CartPage.css';", '')
    .replace("import { useCart } from '../../../app/providers';",
      `const useCart = () => (${JSON.stringify({ cart: [], cartLoading: false, cartSyncing: false, cartBlocked: false, ...state })});`)
    .replace("import ProductPhoto from '../../products/components/ProductPhoto';", 'const ProductPhoto = () => null;')
    .replace("import { money } from '../../../shared/utils/format';", 'const money = value => String(value);')
    .replace("import { api } from '../../../shared/api/apiClient';", 'const api = async () => [];')
    .replace("from 'react'", `from '${import.meta.resolve('react')}'`)
    .replace("from 'lucide-react'", `from '${import.meta.resolve('lucide-react')}'`);
  const result = await transformWithEsbuild(source, 'CartPage.jsx', { loader: 'jsx', jsx: 'automatic' });
  const code = result.code.replaceAll('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
  const { default: Page } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  return renderToStaticMarkup(React.createElement(Page));
}

test('failed cart loads offer recovery without claiming that the cart is empty', async () => {
  const html = await renderCart({ error: 'Yêu cầu thất bại (500)', cartBlocked: true });
  assert.match(html, /Không tải được giỏ hàng/);
  assert.match(html, /Tải lại giỏ/);
  assert.doesNotMatch(html, /Giỏ hàng đang trống/);
  assert.doesNotMatch(html, /href="#\/checkout"/);
});

test('only a successfully loaded empty cart displays the shopping invitation', async () => {
  const html = await renderCart();
  assert.match(html, /Giỏ hàng đang trống/);
  assert.doesNotMatch(html, /Không tải được giỏ hàng/);
});

test('an unconfirmed cart cannot be presented as a confirmed empty cart', async () => {
  const html = await renderCart({ cartBlocked: true });
  assert.match(html, /Không tải được giỏ hàng/);
  assert.doesNotMatch(html, /Giỏ hàng đang trống/);
});
