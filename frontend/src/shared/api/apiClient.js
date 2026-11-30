const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
let csrf;
const responseCache = new Map();
const inflightGets = new Map();

export const apiUrl = path => `${baseUrl}${path}`;

export function getCached(path) {
  return responseCache.get(path)?.data;
}

export function invalidateCache(prefix) {
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) responseCache.delete(key);
  }
}

async function loadCsrf() {
  const response = await fetch(`${baseUrl}/auth/csrf`, { credentials: 'include' });
  if (!response.ok) throw new Error('Không lấy được phiên bảo mật.');
  csrf = await response.json();
  return csrf;
}

export async function api(path, { method = 'GET', body, token, form = false, requestKey, csrfRetry = true } = {}) {
  // Reuse the cached CSRF token for writes; if session rotation invalidates it,
  // the 403 CSRF_INVALID retry below fetches a fresh token and replays once.
  if (method !== 'GET' && !csrf) await loadCsrf();
  const headers = {};
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  if (csrf && method !== 'GET') headers[csrf.headerName] = csrf.token;
  if (token) headers['X-Guest-Access-Token'] = token;
  if (requestKey) headers['Idempotency-Key'] = requestKey;
  const response = await fetch(`${baseUrl}${path}`, {
    method, credentials: 'include', headers,
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 403 && data?.code === 'CSRF_INVALID' && csrfRetry) {
      csrf = undefined;
      return api(path, { method, body, token, form, requestKey, csrfRetry: false });
    }
    const message = data?.code === 'CSRF_INVALID'
      ? 'Không duy trì được phiên bảo mật. Hãy tải lại trang rồi thử lại; nếu vẫn lỗi, cần kiểm tra cấu hình cookie và địa chỉ API.'
      : data?.message || `Yêu cầu thất bại (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  if (method !== 'GET') {
    if (path.includes('booking') || path.includes('court') || path.includes('tournament')) {
      invalidateCache('/court');
      invalidateCache('/tournament');
      invalidateCache('/admin/bookings');
      invalidateCache('/admin/courts');
    }
    if (path.includes('product') || path.includes('order')) {
      invalidateCache('/products');
    }
    if (path.includes('hero') || path.includes('tournament')) {
      invalidateCache('/hero');
      invalidateCache('/tournament');
    }
  }
  return data;
}

function fetchAndCache(path) {
  if (inflightGets.has(path)) return inflightGets.get(path);
  const promise = api(path).then(data => {
    responseCache.set(path, { data, fetchedAt: Date.now() });
    return data;
  }).finally(() => {
    inflightGets.delete(path);
  });
  inflightGets.set(path, promise);
  return promise;
}

export function cachedApi(path, { ttlMs = 30_000, force = false, onUpdate } = {}) {
  const entry = responseCache.get(path);
  if (entry && !force) {
    if (Date.now() - entry.fetchedAt > ttlMs) {
      fetchAndCache(path).then(fresh => onUpdate?.(fresh)).catch(() => {});
    }
    return Promise.resolve(entry.data);
  }
  return fetchAndCache(path);
}

export function prefetchApi(path, ttlMs = 30_000) {
  const entry = responseCache.get(path);
  if (entry && Date.now() - entry.fetchedAt <= ttlMs) return;
  fetchAndCache(path).catch(() => {});
}

export function resetCsrf() { csrf = undefined; }
