import test from 'node:test';
import assert from 'node:assert/strict';
import { createOptimisticCart } from './optimisticCart.js';

const line = { itemId: 10, variantId: 1, productName: 'Vợt', unitPrice: 100, quantity: 1, lineTotal: 100 };
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test('an unrecoverable failure cancels queued additions and exits syncing', async () => {
  let state;
  let writes = 0;
  const store = createOptimisticCart({ open: async () => [],
    add: async () => { writes++; throw Error('Máy chủ lỗi'); },
    read: async () => { throw Error('Máy chủ lỗi'); } }, value => { state = value; });
  await store.open();
  await Promise.all([store.add(line, 1), store.add(line, 1)]);
  assert.equal(writes, 1);
  assert.equal(state.syncing, false);
  assert.equal(state.blocked, true);
  assert.equal(state.cart.length, 0);
});

test('switching accounts cancels queued writes before the new session can receive them', async () => {
  const opening = deferred();
  let writes = 0;
  const store = createOptimisticCart({ open: () => opening.promise, add: async () => { writes++; return [line]; } }, () => {});
  const task = store.add(line, 1);
  await Promise.resolve();
  store.cancelPending();
  opening.resolve([]);
  await task;
  assert.equal(writes, 0);
});

test('adds immediately while a slow server is pending and retains queued additions', async () => {
  let state;
  const first = deferred();
  let calls = 0;
  const store = createOptimisticCart({ open: async () => [], add: async () => {
    calls++;
    if (calls === 1) { await first.promise; return [line]; }
    return [{ ...line, quantity: 2, lineTotal: 200 }];
  } }, value => { state = value; });
  await store.open();
  const a = store.add(line, 1);
  const b = store.add(line, 1);
  assert.equal(state.cart[0].quantity, 2);
  assert.equal(state.syncing, true);
  assert.equal(store.isPending(), true);
  first.resolve(); await a; await b;
  assert.equal(state.cart[0].quantity, 2);
  assert.equal(state.syncing, false);
  assert.equal(calls, 2);
});

test('failed additions restore confirmed data and expose an error', async () => {
  let state;
  const store = createOptimisticCart({ open: async () => [line], add: async () => { throw Error('Hết hàng'); },
    read: async () => [line] }, value => { state = value; });
  await store.open(); await store.add(line, 1);
  assert.equal(state.cart[0].quantity, 1);
  assert.equal(state.error, 'Hết hàng');
  assert.equal(store.isPending(), false);
});

test('a lost response reads the saved cart without repeating the write', async () => {
  let state;
  let writes = 0;
  const store = createOptimisticCart({ open: async () => [], add: async () => { writes++; throw Error('Mất kết nối'); },
    read: async () => [line] }, value => { state = value; });
  await store.open(); await store.add(line, 1);
  assert.equal(state.cart[0].quantity, 1);
  assert.equal(writes, 1);
});

test('unconfirmed state blocks checkout until a successful refresh', async () => {
  let state;
  const store = createOptimisticCart({ open: async () => [], add: async () => { throw Error('Mất mạng'); },
    read: async () => { throw Error('Mất mạng'); } }, value => { state = value; });
  await store.open(); await store.add(line, 1);
  assert.equal(store.isPending(), true);
  assert.equal(state.blocked, true);
  await store.refresh();
  assert.equal(store.isPending(), false);
});
