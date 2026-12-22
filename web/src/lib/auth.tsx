'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './api';
import type { User } from './types';

interface AuthCtx {
  user: User | null;
  token: string | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string, name: string) => Promise<string | null>;
  signOut: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);
const KEY = 'kb_token';

// localStorage can throw (private windows, blocked storage), so every access is guarded.
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const write = (t: string | null) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* ignore */ } };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const t = read();
    if (!t) { setReady(true); return; }
    api<{ user: User }>('/auth/me', { token: t }).then((r) => {
      if (r.ok) { setToken(t); setUser(r.data.user); } else write(null);
      setReady(true);
    });
  }, []);

  const finish = useCallback((r: { ok: boolean; data: { error?: string; token: string; user: User } }): string | null => {
    if (!r.ok) return r.data?.error ?? 'network';
    write(r.data.token);
    setToken(r.data.token);
    setUser(r.data.user);
    return null;
  }, []);

  const value = useMemo<AuthCtx>(() => ({
    user, token, ready,
    signIn: async (email, password) => finish(await api('/auth/login', { body: { email, password } })),
    signUp: async (email, password, name) => finish(await api('/auth/signup', { body: { email, password, name } })),
    signOut: () => { write(null); setToken(null); setUser(null); },
  }), [user, token, ready, finish]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}
