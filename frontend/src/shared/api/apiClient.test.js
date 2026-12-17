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

test('registration rate limit exposes Retry-After without automatically resending',async t=>{
  const {api,calls}=await client(t,url=>url.endsWith('/csrf')?tokenResponse(url):new Response(JSON.stringify({code:'RATE_LIMITED',message:'Chờ'}),{status:429,headers:{'Retry-After':'45'}}));
  await assert.rejects(api('/auth/register',{method:'POST',body:{}}),error=>error.retryAfterSeconds===45);
  assert.equal(calls.filter(call=>call.url.endsWith('/register')).length,1);
});

test('expired cart session notifies auth, clears CSRF and never replays the failed addition', async t => {
  let expired = true;
  const { api, onPlayerSessionExpired, calls } = await client(t, url => {
    if (url.endsWith('/csrf')) return tokenResponse(url);
    return expired ? json({ code: 'LOGIN_REQUIRED', message: 'Cần đăng nhập' }, 401) : json([]);
  });
  let notifications = 0;
  const unsubscribe = onPlayerSessionExpired(() => { notifications++; });
  await assert.rejects(api('/guest/cart/items', { method: 'POST', body: { variantId: 1, quantity: 1 } }),
    error => error.status === 401 && error.code === 'LOGIN_REQUIRED');
  assert.equal(notifications, 1);
  assert.equal(calls.filter(call => call.url.endsWith('/cart/items')).length, 1);
  expired = false;
  await api('/guest/cart', { method: 'POST' });
  assert.equal(calls.filter(call => call.url.endsWith('/auth/csrf')).length, 2);
  unsubscribe();
  expired = true;
  await assert.rejects(api('/guest/cart'));
  assert.equal(notifications, 1);
});

test('admin expiry, incorrect password and missing cart do not expire the player session', async t => {
  const { api, onPlayerSessionExpired } = await client(t, url => {
    if (url.endsWith('/csrf')) return tokenResponse(url);
    const code = url.includes('/admin/') ? 'LOGIN_REQUIRED' : url.endsWith('/login') ? 'LOGIN_FAILED' : 'CART_ACCESS_DENIED';
    return json({ code }, 401);
  });
  let notifications = 0;
  onPlayerSessionExpired(() => { notifications++; });
  await assert.rejects(api('/admin/courts'));
  await assert.rejects(api('/auth/login', { method: 'POST' }));
  await assert.rejects(api('/guest/cart'));
  assert.equal(notifications, 0);
});

test('authenticated cart requests retain cookies and do not expire the session', async t => {
  const { api, onPlayerSessionExpired, calls } = await client(t, url => url.endsWith('/csrf') ? tokenResponse(url) : json([]));
  let notifications = 0;
  onPlayerSessionExpired(() => { notifications++; });
  await api('/guest/cart', { method: 'POST' });
  await api('/guest/cart/items', { method: 'POST', body: { variantId: 1, quantity: 1 } });
  await api('/guest/cart');
  assert.equal(notifications, 0);
  assert.ok(calls.every(call => call.credentials === 'include'));
});

test('cart cancellation reaches both CSRF loading and the write request', async t => {
  const { api, calls } = await client(t, url => url.endsWith('/csrf') ? tokenResponse(url) : json([]));
  const controller = new AbortController();
  await api('/guest/cart/items', { method: 'POST', body: { variantId: 1, quantity: 1 }, signal: controller.signal });
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.signal === controller.signal));
});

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

test('a network/CORS failure before login displays a server connection error and sends no credentials', async t => {
  const { api, calls } = await client(t, () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(api('/auth/login', { method: 'POST' }), error => error.code === 'NETWORK_ERROR' && /Không kết nối được máy chủ/.test(error.message));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/v1/auth/csrf');
});

test('a login network failure does not automatically replay the POST', async t => {
  const { api, calls } = await client(t, url => {
    if (url.endsWith('/csrf')) return tokenResponse(url);
    throw new TypeError('Failed to fetch');
  });
  await assert.rejects(api('/auth/login', { method: 'POST' }), error => error.code === 'NETWORK_ERROR');
  assert.equal(calls.filter(call => call.method === 'POST').length, 1);
});

test('a Render HTML 502 during CSRF loading is reported as an outage', async t => {
  const { api } = await client(t, () => new Response('<html>Bad Gateway</html>', { status: 502 }));
  await assert.rejects(api('/auth/login', { method: 'POST' }), error => error.status === 502 && error.code === 'API_UNAVAILABLE');
});

test('gateway failure after CSRF loading is reported without JSON parsing errors', async t => {
  const { api, calls } = await client(t, url => url.endsWith('/csrf') ? tokenResponse(url) : new Response('Unavailable', { status: 503 }));
  await assert.rejects(api('/auth/login', { method: 'POST' }), error => error.status === 503 && error.code === 'API_UNAVAILABLE');
  assert.equal(calls.length, 2);
});

test('incorrect passwords keep the authentication error instead of becoming network errors', async t => {
  const { api } = await client(t, url => url.endsWith('/csrf') ? tokenResponse(url) : json({ code: 'LOGIN_FAILED', message: 'Sai tài khoản hoặc mật khẩu' }, 401));
  await assert.rejects(api('/auth/login', { method: 'POST' }), error => error.status === 401 && error.code === 'LOGIN_FAILED');
});

test('a proxy returning HTML with HTTP 200 cannot be used as a CSRF token', async t => {
  const { api, calls } = await client(t, () => new Response('<html>Proxy error</html>'));
  await assert.rejects(api('/auth/login', { method: 'POST' }), error => error.code === 'INVALID_API_RESPONSE');
  assert.equal(calls.length, 1);
});
