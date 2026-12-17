import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogProducts, firstVariant, productImages } from './catalog.js';

const paddle = { id: 1, name: 'Vợt xanh ngọc', brand: 'JOOLA', category: 'Vợt', sku: 'PZ-001', active: true, variantId: 11, imageUrl: '/main.jpg', images: ['/back.jpg', '/main.jpg'], variants: [{ id: 11, active: false, price: 1, stock: 20 }, { id: 12, active: true, price: 200, stock: 0 }, { id: 13, active: true, price: 300, stock: 2, sku: 'BLUE-13', imageUrl: '/blue.jpg' }] };
const shirt = { id: 2, name: 'Áo trắng', brand: 'JOOLA', category: 'Áo', active: true, price: 100, stock: 2 };
test('search supports Vietnamese without accents and variant SKU', () => {
  assert.deepEqual(catalogProducts([paddle, shirt], { keyword: 'vot xanh' }).map(p => p.id), [1]);
  assert.equal(catalogProducts([paddle, shirt], { keyword: 'blue-13' }).length, 1);
});
test('store excludes inactive products without changing administrator data', () => {
  const input = [paddle, { ...shirt, active: false }];
  assert.equal(catalogProducts(input).length, 1);
  assert.equal(input.length, 2);
});
test('stock filter checks all active variants and ignores inactive stock', () => {
  assert.equal(catalogProducts([paddle], { inStock: true }).length, 1);
  assert.equal(catalogProducts([{ ...paddle, variants: paddle.variants.slice(0, 2) }], { inStock: true }).length, 0);
});
test('sorting uses the same active variant price shown on the card', () => {
  assert.equal(firstVariant(paddle).id, 12);
  assert.deepEqual(catalogProducts([paddle, shirt], { sort: 'price-low' }).map(p => p.id), [2, 1]);
  assert.deepEqual(catalogProducts([paddle, shirt], { sort: 'price-high', category: 'Vợt' }).map(p => p.id), [1]);
});
test('a product with no active variant cannot be sold using the product ID', () => {
  const selected = firstVariant({ ...paddle, variants: [paddle.variants[0]] });
  assert.equal(selected.id, paddle.variantId);
  assert.equal(selected.active, false);
  assert.equal(selected.stock, 0);
});
test('gallery keeps the selected colour and never mixes in other variant photos', () => {
  assert.deepEqual(productImages(paddle, paddle.variants[2]), ['/blue.jpg']);
  assert.deepEqual(productImages(paddle, paddle.variants[1]), ['/main.jpg', '/back.jpg']);
  assert.deepEqual(productImages({}), []);
});
