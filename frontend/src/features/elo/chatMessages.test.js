import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeChatMessages, chatDisplayMessages, createChatOutbox } from './chatMessages.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
const entry = (id, content = 'a') => ({ clientMessageId: `client-${id}`, playerId: 1, fullName: 'Khách A', team: 'A', content, createdAt: '2026-12-17T14:00:00Z' });

test('unchanged live refreshes preserve the message list and delivery is deduplicated', () => {
  const first = { ...entry(1), id: 1 };
  const current = [first];
  assert.equal(mergeChatMessages(current, []), current);
  assert.equal(mergeChatMessages(current, [{ ...first }]), current);
  const merged = mergeChatMessages(current, [{ ...entry(2), id: 2 }, first]);
  assert.deepEqual(merged.map(message => message.id), [1, 2]);
  assert.equal(chatDisplayMessages(merged, [{ ...entry(2), delivery: 'sending' }]).length, 2);
});

test('pending and saved messages keep the same author and group consecutive messages only', () => {
  const first = { ...entry(1), id: 1 };
  const pending = { ...entry(2), delivery: 'sending' };
  const before = chatDisplayMessages([first], [pending]);
  const after = chatDisplayMessages([first, { ...entry(2), id: 2 }], []);
  assert.equal(before[1].fullName, after[1].fullName);
  assert.equal(before[1].followup, true);
  assert.equal(after[1].followup, true);
  assert.equal(chatDisplayMessages([first, { ...entry(2), id: 2, playerId: 2 }], [])[1].followup, false);
  assert.equal(chatDisplayMessages([first, { ...entry(2), id: 2, createdAt: '2026-12-17T14:03:00Z' }], [])[1].followup, false);
});

test('multiple messages queue immediately and send in order without parallel requests', async () => {
  let release;
  const calls = [], delivered = [];
  let state;
  const queue = createChatOutbox({
    send: async message => { calls.push(message.content); if (calls.length === 1) await new Promise(resolve => { release = resolve; }); return { ...message, id: calls.length }; },
    onChange: entries => { state = entries; }, onDelivered: message => delivered.push(message.content),
  });
  queue.enqueue(entry(1, 'a')); queue.enqueue(entry(2, 'b')); queue.enqueue(entry(3, 'c'));
  assert.deepEqual(calls, ['a']);
  assert.deepEqual(state.map(item => item.delivery), ['sending', 'queued', 'queued']);
  release(); await tick();
  assert.deepEqual(calls, ['a', 'b', 'c']);
  assert.deepEqual(delivered, ['a', 'b', 'c']); assert.deepEqual(state, []);
});

test('failed messages retry with the same key without blocking later messages', async () => {
  let state; const calls = [];
  const queue = createChatOutbox({
    send: async message => { calls.push(message); if (calls.length === 1) throw new Error('Mất mạng'); return { ...message, id: calls.length }; },
    onChange: entries => { state = entries; }, onDelivered: () => {},
  });
  queue.enqueue(entry(1)); queue.enqueue(entry(2, 'b')); await tick();
  assert.equal(state.length, 1); assert.equal(state[0].delivery, 'failed');
  queue.retry('client-1'); await tick();
  assert.equal(calls[2].clientMessageId, calls[0].clientMessageId); assert.deepEqual(state, []);
});

test('a live acknowledgement confirms delivery even when the POST reply is lost', async () => {
  let reject; let state; let failures = 0;
  const queue = createChatOutbox({
    send: () => new Promise((resolve, fail) => { reject = fail; }),
    onChange: entries => { state = entries; }, onDelivered: () => {}, onError: () => failures++,
  });
  queue.enqueue(entry(1)); queue.confirm(['client-1']);
  reject(new Error('Lost reply')); await tick();
  assert.deepEqual(state, []); assert.equal(failures, 0);
});

test('unmounting stops queued requests and late UI updates', async () => {
  let release; let calls = 0; let delivered = 0;
  const queue = createChatOutbox({
    send: message => { calls++; return new Promise(resolve => { release = () => resolve(message); }); },
    onChange: () => {}, onDelivered: () => delivered++,
  });
  queue.enqueue(entry(1)); queue.enqueue(entry(2)); queue.dispose(); release(); await tick();
  assert.equal(calls, 1); assert.equal(delivered, 0);
});
