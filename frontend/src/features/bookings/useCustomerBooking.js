import { useEffect, useState } from 'react';
import { api } from '../../shared/api/apiClient';
import { usePlayerAuth } from '../auth/PlayerAuthContext';

// Private responses stay in component state and are discarded when the account/path changes.
export function useCustomerBooking(path) {
  const { user } = usePlayerAuth();
  const key = `${user?.username || ''}:${path}`;
  const [result, setResult] = useState({ key: '', data: null, loading: true, error: '' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    let controller;
    const load = () => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      setResult(previous => ({ key, data: previous.key === key ? previous.data : null, loading: true, error: '' }));
      api(path, { signal: current.signal }).then(data => {
        if (active && !current.signal.aborted) setResult({ key, data, loading: false, error: '' });
      }).catch(error => {
        if (active && !current.signal.aborted) setResult({ key, data: null, loading: false, error: error.message });
      });
    };
    const refreshVisible = () => { if (document.visibilityState === 'visible') load(); };
    load();
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    const timer = window.setInterval(refreshVisible, 30_000);
    return () => {
      active = false; controller?.abort(); window.clearInterval(timer);
      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [key, revision]);
  return { ...(result.key === key ? result : { data: null, loading: true, error: '' }),
    refresh: () => setRevision(value => value + 1) };
}
