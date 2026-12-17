const baseUrl = import.meta.env?.VITE_API_URL || '/api/v1';
const csrfTokens = new Map();
const responseCache = new Map();
const inflightGets = new Map();
const sessionExpiredListeners = new Set();

export function onPlayerSessionExpired(listener) {
  sessionExpiredListeners.add(listener);
  return () => sessionExpiredListeners.delete(listener);
}

export const apiUrl = path => `${baseUrl}${path}`;

export function getCached(path) {
  return responseCache.get(path)?.data;
}

export function invalidateCache(prefix) {
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) responseCache.delete(key);
  }
}

const sessionRealm = path => /^\/(admin|staff)(\/|$)/.test(path) ? 'admin' : 'player';

async function fetchResponse(path, options) {
  try {
    return await fetch(`${baseUrl}${path}`, options);
  } catch (cause) {
    if (!(cause instanceof TypeError)) throw cause;
    const error = new Error('Không kết nối được máy chủ. Vui lòng kiểm tra mạng hoặc thử lại sau.', { cause });
    error.code = 'NETWORK_ERROR';
    throw error;
  }
}

function unavailableError(status) {
  const error = new Error(`Máy chủ đang tạm thời gián đoạn (${status}). Vui lòng thử lại sau.`);
  error.status = status;
  error.code = 'API_UNAVAILABLE';
  return error;
}

async function loadCsrf(realm, signal) {
  const path = realm === 'admin' ? '/admin/auth/csrf' : '/auth/csrf';
  const response = await fetchResponse(path, { credentials: 'include', signal });
  if ([502, 503, 504].includes(response.status)) throw unavailableError(response.status);
  if (!response.ok) {
    const error = new Error('Không lấy được phiên bảo mật. Vui lòng thử lại sau.');
    error.status = response.status;
    throw error;
  }
  const csrf = await response.json().catch(() => null);
  if (!csrf || typeof csrf.headerName !== 'string' || !csrf.headerName || typeof csrf.token !== 'string' || !csrf.token) {
    const error = new Error('Máy chủ trả về phiên bảo mật không hợp lệ. Vui lòng tải lại trang hoặc thử lại sau.');
    error.code = 'INVALID_API_RESPONSE';
    throw error;
  }
  csrfTokens.set(realm, csrf);
  return csrf;
}

export async function api(path, { method = 'GET', body, token, form = false, requestKey, csrfRetry = true, signal } = {}) {
  // Reuse the cached CSRF token for writes; if session rotation invalidates it,
  // the 403 CSRF_INVALID retry below fetches a fresh token and replays once.
  const realm = sessionRealm(path);
  if (method !== 'GET' && !csrfTokens.has(realm)) await loadCsrf(realm, signal);
  const csrf = csrfTokens.get(realm);
  const headers = {};
  if (body !== undefined && !form) headers['Content-Type'] = 'application/json';
  if (csrf && method !== 'GET') headers[csrf.headerName] = csrf.token;
  if (token) headers['X-Guest-Access-Token'] = token;
  if (requestKey) headers['Idempotency-Key'] = requestKey;
  const response = await fetchResponse(path, {
    method, credentials: 'include', headers, signal,
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  if ([502, 503, 504].includes(response.status)) throw unavailableError(response.status);
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 403 && data?.code === 'CSRF_INVALID' && csrfRetry) {
      csrfTokens.delete(realm);
      return api(path, { method, body, token, form, requestKey, csrfRetry: false, signal });
    }
    const message = data?.code === 'CSRF_INVALID'
      ? 'Không duy trì được phiên bảo mật. Hãy tải lại trang rồi thử lại; nếu vẫn lỗi, cần kiểm tra cấu hình cookie và địa chỉ API.'
      : data?.message || `Yêu cầu thất bại (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.code = data?.code;
    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After'));
      error.retryAfterSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60;
    }
    if (realm === 'player' && response.status === 401 && data?.code === 'LOGIN_REQUIRED') {
      resetCsrf();
      for (const listener of sessionExpiredListeners) listener();
    }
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

export function resetCsrf(realm = 'player') {
  csrfTokens.delete(realm);
  invalidateCache(realm === 'admin' ? '/admin/' : '/auth/');
  if (realm === 'admin') invalidateCache('/staff/');
}
