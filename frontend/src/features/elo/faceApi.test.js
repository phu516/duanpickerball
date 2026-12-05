import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaceClient } from './faceApi.js';

test('hosting empty, HTML and invalid JSON responses do not start scanning', async () => {
  for (const body of ['', '<html>SPA</html>', '{}', '[]', 'null']) {
    const post = createFaceClient('/face-api', async () => new Response(body));
    await assert.rejects(post('/challenge/identify', new AbortController().signal), /Chưa thể/);
  }
});

test('public service URL receives challenge and multipart frame without manually setting content type', async () => {
  const requests = [];
  const post = createFaceClient('https://face.example.com/', async (url, options) => {
    requests.push({ url, ...options });
    return Response.json(url.includes('/challenge/') ? { challenge: 'key', pose: 'front' } : { completed: 3, proof: 'proof' });
  });
  const signal = new AbortController().signal;
  await post('/challenge/identify', signal);
  const body = new FormData();
  await post('/frame/key', signal, body);
  assert.equal(requests[0].url, 'https://face.example.com/challenge/identify');
  assert.equal(requests[1].body, body);
  assert.equal(requests[1].headers, undefined);
});

test('service errors and cancellation retain their meaning', async () => {
  const post = createFaceClient('/face-api', async () => Response.json({ detail: 'Chưa cài mô hình' }, { status: 503 }));
  await assert.rejects(post('/challenge/identify', new AbortController().signal), /Chưa cài mô hình/);
  const controller = new AbortController();
  controller.abort();
  const cancelled = createFaceClient('/face-api', async () => { throw controller.signal.reason; });
  await assert.rejects(cancelled('/challenge/identify', controller.signal), { name: 'AbortError' });
});
