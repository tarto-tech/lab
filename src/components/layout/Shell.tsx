'use client';
import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
const LAB  = process.env.NEXT_PUBLIC_LAB_NAME || 'Sri Siddeshwara Diagnostic';
const LOGO = process.env.NEXT_PUBLIC_LOGO_URL || '/logo-placeholder.svg';

const NAV = [
  { href: '/billing',  label: 'Billing',  icon: '🧾', roles: ['admin', 'receptionist'] },
  { href: '/results',  label: 'Results',  icon: '🔬', roles: ['admin', 'receptionist'] },
  { href: '/reports',  label: 'Reports',  icon: '📄', roles: ['admin', 'receptionist'] },
  { href: '/finance',  label: 'Finance',  icon: '💰', roles: ['admin'] },
  { href: '/admin',    label: 'Admin',    icon: '⚙️',  roles: ['admin'] },
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const { user, loading, logout } = useAuth();

  useEffect(() => {
    if (!loading && !user) window.location.href = '/login';
  }, [user, loading]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === '/' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      (document.querySelector('[data-global-search]') as HTMLInputElement)?.focus();
    }
  }, []);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  if (loading) return <div className="flex items-center justify-center h-screen text-sm text-slate-500">Loading…</div>;
  if (!user) return null;

  const visibleNav = NAV.filter(n => n.roles.includes(user.role));

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: 'var(--canvas)' }}>
      {/* Sidebar */}
      <aside
        className="flex flex-col border-r shrink-0 transition-all duration-150 no-print"
        style={{
          width: collapsed ? 'var(--rail-collapsed)' : 'var(--rail-w)',
          borderColor: 'var(--border)',
          background: 'white',
        }}
      >
        {/* Logo */}
        <div className="flex items-center gap-2 px-3 border-b shrink-0" style={{ height: 'var(--topbar-h)', borderColor: 'var(--border)' }}>
          {LOGO
            ? <img src={LOGO} alt={LAB} style={{ width: 28, height: 28, objectFit: 'contain', borderRadius: 4, flexShrink: 0 }} />
            : <span className="text-blue-700 font-bold text-base">🧪</span>
          }
          {!collapsed && <span className="font-bold text-sm text-slate-800 truncate" title={LAB}>{LAB}</span>}
        </div>

        {/* Nav */}
        <nav className="flex-1 py-2 overflow-y-auto">
          {visibleNav.map(item => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-3 mx-1 px-2 rounded transition-colors"
                style={{
                  height: '34px',
                  fontSize: '12px',
                  fontWeight: active ? 600 : 400,
                  background: active ? '#eff6ff' : 'transparent',
                  color: active ? '#1d4ed8' : '#374151',
                }}
              >
                <span style={{ fontSize: '14px', width: '20px', textAlign: 'center', flexShrink: 0 }}>{item.icon}</span>
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* User + collapse */}
        <div className="border-t p-2 shrink-0" style={{ borderColor: 'var(--border)' }}>
          {!collapsed && (
            <div className="px-2 py-1 mb-1">
              <div className="text-xs font-semibold text-slate-700 truncate">{user.name}</div>
              <div className="text-2xs text-slate-400 capitalize">{user.role}</div>
            </div>
          )}
          <div className="flex gap-1">
            <button onClick={() => setCollapsed(c => !c)} className="btn-secondary flex-1 text-xs" style={{ height: '26px', padding: '0 6px' }}>
              {collapsed ? '→' : '←'}
            </button>
            {!collapsed && (
              <button onClick={logout} className="btn-secondary text-xs" style={{ height: '26px', padding: '0 8px' }}>
                Sign out
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Topbar */}
        <header
          className="flex items-center gap-3 px-4 border-b shrink-0 no-print"
          style={{ height: 'var(--topbar-h)', borderColor: 'var(--border)', background: 'white' }}
        >
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            {NAV.find(n => pathname.startsWith(n.href))?.label || 'Dashboard'}
          </span>
          <div className="flex-1" />
          <input
            data-global-search
            placeholder="Search… (/)"
            className="erp-input"
            style={{ width: '200px' }}
            onKeyDown={e => {
              if (e.key === 'Escape') (e.target as HTMLInputElement).blur();
            }}
          />
        </header>

        {/* Content */}
        <main className="flex-1 overflow-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}
