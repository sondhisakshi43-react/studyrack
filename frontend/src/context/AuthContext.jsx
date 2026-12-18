import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, onUnauthorized, tokenStore } from '../lib/api';

const AuthContext = createContext(null);

/**
 * Session = JWT in localStorage (survives refresh). On load we validate it with
 * GET /api/auth/me. Logout clears the token and the user; App remounts every
 * data provider keyed by user id, so no previous user's data stays in memory.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(tokenStore.get() ? 'loading' : 'anonymous');

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    setStatus('anonymous');
  }, []);

  useEffect(() => {
    onUnauthorized(logout);
    if (!tokenStore.get()) return;
    api('/api/auth/me')
      .then(({ user: u }) => {
        setUser(u);
        setStatus('authenticated');
      })
      .catch(() => logout());
  }, [logout]);

  const startSession = useCallback(({ token, user: u }) => {
    tokenStore.set(token);
    setUser(u);
    setStatus('authenticated');
  }, []);

  const login = useCallback(
    async (email, password) => startSession(await api('/api/auth/login', { method: 'POST', body: { email, password } })),
    [startSession],
  );
  const register = useCallback(
    async (name, email, password) =>
      startSession(await api('/api/auth/register', { method: 'POST', body: { name, email, password } })),
    [startSession],
  );
  const updateProfile = useCallback(async (patch) => {
    const { user: u } = await api('/api/auth/me', { method: 'PATCH', body: patch });
    setUser(u);
    return u;
  }, []);
  const refreshUser = useCallback(async () => {
    const { user: u } = await api('/api/auth/me');
    setUser(u);
  }, []);

  const value = useMemo(
    () => ({ user, status, login, register, logout, updateProfile, refreshUser }),
    [user, status, login, register, logout, updateProfile, refreshUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
