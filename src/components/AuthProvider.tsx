'use client';
import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { useRouter } from 'next/navigation';

interface User { id: string; name: string; username: string; role: string; }
interface AuthCtx {
  user: User | null;
  loading: boolean;
  setUser: (u: User | null) => void;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({
  user: null, loading: true,
  setUser: () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  // Prevent duplicate /api/auth/me calls on remount (React Strict Mode fires effects twice)
  const fetched = useRef(false);

  useEffect(() => {
    if (fetched.current) return;
    fetched.current = true;
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { setUserState(d?.user ?? null); setLoading(false); })
      .catch(() => { setUserState(null); setLoading(false); });
  }, []);

  function setUser(u: User | null) {
    setUserState(u);
    // Allow any in-flight loading guard to clear
    setLoading(false);
  }

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    setUserState(null);
    // Hard navigate so server components and middleware both see the cleared cookie
    window.location.href = '/login';
  };

  return <Ctx.Provider value={{ user, loading, setUser, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
