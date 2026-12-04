import test from 'node:test';
import assert from 'node:assert/strict';

async function client(t, respond) {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options });
    return respond(url, options, calls);
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const api = await import(`./apiClient.js?test=${encodeURIComponent(t.name)}`);
  return { ...api, calls };
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const tokenResponse = url => json({ headerName: 'X-XSRF-TOKEN', token: url.includes('/admin/') ? 'admin-token' : 'player-token' });

test('customer, admin and staff writes select the correct CSRF token', async t => {
  const { api, calls } = await client(t, url => url.endsWith('/csrf') ? tokenResponse(url) : json({}));
  await api('/admin/auth/login', { method: 'POST' });
  await api('/auth/login', { method: 'POST' });
  await api('/admin/courts/1/price-rules/slot-price', { method: 'POST' });
  await api('/staff/orders/1/dispatch-to-court', { method: 'POST' });
  await api('/guest/bookings', { method: 'POST' });
  const writes = calls.filter(call => call.method === 'POST');
  assert.deepEqual(writes.map(call => call.headers['X-XSRF-TOKEN']),
    ['admin-token', 'player-token', 'admin-token', 'admin-token', 'player-token']);
  assert.equal(calls.filter(call => call.url.endsWith('/csrf')).length, 2);
  assert.ok(calls.every(call => call.credentials === 'include'));
});

test('customer logout clears only the customer token', async t => {
  const { api, resetCsrf, calls } = await client(t, url => url.endsWith('/csrf') ? tokenResponse(url) : json({}));
  await api('/admin/courts/1/lock', { method: 'POST' });
  await api('/auth/logout', { method: 'POST' });
  resetCsrf();
  await api('/admin/courts/1/unlock', { method: 'POST' });
  await api('/auth/login', { method: 'POST' });
  assert.equal(calls.filter(call => call.url === '/api/v1/admin/auth/csrf').length, 1);
  assert.equal(calls.filter(call => call.url === '/api/v1/auth/csrf').length, 2);
});

test('admin logout clears only the admin token', async t => {
  const { api, resetCsrf, calls } = await client(t, url => url.endsWith('/csrf') ? tokenResponse(url) : json({}));
  await api('/auth/login', { method: 'POST' });
  await api('/admin/auth/logout', { method: 'POST' });
  resetCsrf('admin');
  await api('/guest/bookings', { method: 'POST' });
  await api('/admin/auth/login', { method: 'POST' });
  assert.equal(calls.filter(call => call.url === '/api/v1/auth/csrf').length, 1);
  assert.equal(calls.filter(call => call.url === '/api/v1/admin/auth/csrf').length, 2);
});

test('admin CSRF retry refreshes only the admin token', async t => {
  let failed = false;
  const { api, calls } = await client(t, url => {
    if (url.endsWith('/csrf')) return tokenResponse(url);
    if (url.includes('/admin/courts') && !failed) {
      failed = true;
      return json({ code: 'CSRF_INVALID' }, 403);
    }
    return json({});
  });
  await api('/auth/login', { method: 'POST' });
  await api('/admin/courts/1/lock', { method: 'POST' });
  await api('/guest/bookings', { method: 'POST' });
  assert.equal(calls.filter(call => call.url === '/api/v1/admin/auth/csrf').length, 2);
  assert.equal(calls.filter(call => call.url === '/api/v1/auth/csrf').length, 1);
  assert.equal(calls.filter(call => call.url === '/api/v1/admin/courts/1/lock').length, 2);
});
