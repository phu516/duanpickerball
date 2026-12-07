import test from 'node:test';
import assert from 'node:assert/strict';
import { createOptimisticCart } from './optimisticCart.js';

const line = { itemId: 10, variantId: 1, productName: 'Vợt', unitPrice: 100, quantity: 1, lineTotal: 100 };
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test('submit reports success only after the server has stored the product', async () => {
  const write = deferred();
  let finished = false;
  const store = createOptimisticCart({ open: async () => [], add: () => write.promise }, () => {});
  const submitted = store.submit(line, 1).then(() => { finished = true; });
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(finished, false);
  write.resolve([line]);
  await submitted;
  assert.equal(finished, true);
  assert.equal(store.isPending(), false);
});

test('submit rejects a failed write even when reading the cart succeeds', async () => {
  const store = createOptimisticCart({ open: async () => [],
    add: async () => { throw Error('Không lưu được'); }, read: async () => [] }, () => {});
  await assert.rejects(store.submit(line, 1), /Không lưu được/);
  assert.equal(store.isPending(), false);
});

test('the next add automatically recovers a blocked cart before enqueuing a new write', async () => {
  let state;
  let offline = true;
  let writes = 0;
  const store = createOptimisticCart({ open: async () => [],
    add: async () => { writes++; if (offline) throw Error('Mất mạng'); return [line]; },
    read: async () => { throw Error('Mất mạng'); } }, value => { state = value; });
  await store.open();
  await store.add(line, 1);
  assert.equal(state.blocked, true);
  offline = false;
  await store.enqueue(line, 1);
  await store.refresh();
  assert.equal(writes, 2);
  assert.equal(state.blocked, false);
});

test('failed recovery exposes the server error and does not submit another write', async () => {
  let offline = false;
  let writes = 0;
  const store = createOptimisticCart({ open: async () => { if (offline) throw Error('Máy chủ chưa phản hồi'); return []; },
    add: async () => { writes++; throw Error('Mất mạng'); },
    read: async () => { throw Error('Mất mạng'); } }, () => {});
  await store.open(); await store.add(line, 1);
  offline = true;
  await assert.rejects(store.enqueue(line, 1), /Máy chủ chưa phản hồi/);
  assert.equal(writes, 1);
});

test('recovery cannot enqueue an old operation after switching accounts', async () => {
  const read = deferred();
  let opens = 0;
  let writes = 0;
  const store = createOptimisticCart({ open: async () => ++opens === 1 ? [] : read.promise,
    add: async () => { writes++; throw Error('Mất mạng'); },
    read: async () => { throw Error('Mất mạng'); } }, () => {});
  await store.open(); await store.add(line, 1);
  const recovery = store.enqueue(line, 1);
  store.cancelPending(); read.resolve([]);
  await assert.rejects(recovery, /Tài khoản đã thay đổi/);
  assert.equal(writes, 1);
});

test('thirteen rapid clicks keep thirteen items after synchronization', async () => {
  let state;
  let saved = 0;
  let writes = 0;
  const store = createOptimisticCart({ open: async () => [], add: async (id, quantity) => {
    saved += quantity; writes++;
    return [{ ...line, quantity: saved, lineTotal: saved * 100 }];
  } }, value => { state = value; });
  await store.open();
  const clicks = Array.from({ length: 13 }, () => store.add({ ...line, available: 50 }, 1));
  assert.equal(state.cart[0].quantity, 13);
  await Promise.all(clicks);
  assert.equal(state.cart[0].quantity, 13);
  assert.equal(saved, 13);
  assert.equal(writes, 1);
});

test('two additions of fifteen stay at thirty and exceeding stock preserves the cart', async () => {
  let state;
  let saved = 0;
  const store = createOptimisticCart({ open: async () => [], add: async (id, quantity) => {
    saved += quantity;
    return [{ ...line, available: 50, quantity: saved, lineTotal: saved * 100 }];
  } }, value => { state = value; });
  await store.open();
  const product = { ...line, available: 50 };
  await Promise.all([store.add(product, 15), store.add(product, 15)]);
  assert.equal(state.cart[0].quantity, 30);
  assert.equal(saved, 30);
  assert.throws(() => store.add(product, 21), /tồn kho/);
  assert.equal(state.cart[0].quantity, 30);
});

test('a later addition stays visible while the first write finishes', async () => {
  let state;
  const writing = deferred();
  const started = deferred();
  let saved = 0;
  let calls = 0;
  const store = createOptimisticCart({ open: async () => [], add: async (id, quantity) => {
    calls++;
    if (calls === 1) { started.resolve(); await writing.promise; }
    saved += quantity;
    return [{ ...line, quantity: saved, lineTotal: saved * 100 }];
  } }, value => { state = value; });
  await store.open();
  const first = store.add(line, 15);
  await started.promise;
  const second = store.add(line, 15);
  writing.resolve();
  await first;
  assert.equal(state.cart[0].quantity, 30);
  await second;
  assert.equal(state.cart[0].quantity, 30);
});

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
  assert.equal(state.cart[0].quantity, 2);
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
    if (calls === 1) { await first.promise; return [{ ...line, quantity: 2, lineTotal: 200 }]; }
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
  assert.equal(calls, 1);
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
