const unavailable = 'Chưa thể kết nối dịch vụ quét mặt. Vui lòng thử lại sau.';

export function createFaceClient(base, fetcher = globalThis.fetch) {
  return async function post(path, signal, body) {
    let response;
    try {
      response = await fetcher(base.replace(/\/$/, '') + path, {
        method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]), body,
      });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error(unavailable);
    }
    const text = await response.text();
    let result;
    try { result = JSON.parse(text); } catch { /* A hosting rewrite may return HTML or an empty body. */ }
    if (!response.ok) {
      throw new Error(typeof result?.detail === 'string' ? result.detail : unavailable);
    }
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(unavailable);
    if (path.startsWith('/challenge/') &&
        (typeof result.challenge !== 'string' || !result.challenge || !['front', 'left', 'right'].includes(result.pose))) {
      throw new Error(unavailable);
    }
    if (path.startsWith('/frame/') &&
        (!Number.isInteger(result.completed) || result.completed < 0 || result.completed > 3 ||
         (result.completed === 3 ? typeof result.proof !== 'string' || !result.proof : !['front', 'left', 'right'].includes(result.pose)))) {
      throw new Error(unavailable);
    }
    return result;
  };
}
