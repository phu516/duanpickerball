import { createContext, useContext, useEffect, useState } from 'react';
import { api, resetCsrf, onPlayerSessionExpired } from '../../shared/api/apiClient';
import { navigate } from '../../app/router';

const PlayerAuthContext = createContext(null);

export function PlayerAuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [sessionChanging, setSessionChanging] = useState(false);

  useEffect(() => onPlayerSessionExpired(() => {
    if (!user || sessionChanging) return;
    setUser(null);
    const next = location.hash.slice(1) || '/';
    navigate(`/login?reason=player-session&next=${encodeURIComponent(next)}`, { replace: true });
  }), [user, sessionChanging]);

  useEffect(() => {
    let active = true;
    api('/auth/me').then(account => { if (active) setUser(account); })
      .catch(() => { if (active) setUser(null); });
    return () => { active = false; };
  }, []);

  async function login(username, password) {
    setSessionChanging(true);
    try {
      await api('/auth/login', { method: 'POST', body: new URLSearchParams({ username, password }), form: true });
      resetCsrf();
      try {
        const account = await api('/auth/me');
        setUser(account);
        return account;
      } catch (error) {
        setUser(null);
        if (error.status === 403) {
          await api('/auth/logout', { method: 'POST' }).catch(() => {});
          resetCsrf();
          throw new Error('Vui lòng dùng tài khoản người chơi để đăng nhập tại đây.');
        }
        throw error;
      }
    } finally { setSessionChanging(false); }
  }

  async function logout() {
    setSessionChanging(true);
    try {
      await api('/auth/logout', { method: 'POST' });
      resetCsrf();
      setUser(null);
    } finally { setSessionChanging(false); }
  }

  return <PlayerAuthContext.Provider value={{ user, sessionChanging, login, logout, invalidateSession: () => setUser(null) }}>{children}</PlayerAuthContext.Provider>;
}

export function usePlayerAuth() { return useContext(PlayerAuthContext); }
