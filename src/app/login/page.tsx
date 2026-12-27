'use client';
import { useState, FormEvent } from 'react';
import { useAuth } from '@/components/AuthProvider';
const LAB  = process.env.NEXT_PUBLIC_LAB_NAME || 'Sri Siddeshwara Diagnostic';
const LOGO = process.env.NEXT_PUBLIC_LOGO_URL || '/logo-placeholder.svg';

export default function LoginPage() {
  const { setUser } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError]     = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error?.message || 'Login failed'); return; }

      // Inject user into AuthContext BEFORE navigating so Shell never sees user=null
      setUser(data.user);

      // Hard navigate: flushes the cookie to all server components and middleware
      window.location.href = '/billing';
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--canvas)' }}>
      <div className="panel" style={{ width: 360, padding: '32px' }}>
        <div className="text-center mb-6">
          <div style={{ fontSize: '28px' }}>
            {LOGO
              ? <img src={LOGO} alt={LAB} style={{ width: 56, height: 56, objectFit: 'contain', margin: '0 auto' }} />
              : '🧪'
            }
          </div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: '#1d4ed8', marginTop: '4px' }}>{LAB}</div>
          <div style={{ fontSize: '11px', color: '#64748b' }}>Diagnostic Lab Management System</div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div>
            <label className="erp-label">Username</label>
            <input
              className="erp-input"
              value={username}
              onChange={e => setUsername(e.target.value)}
              autoFocus
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label className="erp-label">Password</label>
            <input
              type="password"
              className="erp-input"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          {error && <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">{error}</div>}
          <button type="submit" className="btn-primary w-full mt-1" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <div className="mt-4 p-3 rounded text-xs" style={{ background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div className="font-semibold text-slate-600 mb-1">Demo Credentials</div>
          <div className="text-slate-500">admin / Admin@123</div>
          <div className="text-slate-500">receptionist / Recep@123</div>
        </div>
      </div>
    </div>
  );
}
