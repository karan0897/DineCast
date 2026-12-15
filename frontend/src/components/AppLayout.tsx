import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity,
  ChefHat,
  LogOut,
  Menu as MenuIcon,
  Shield,
  Utensils,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { HealthStatus } from '../types';

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    let active = true;
    const fetchHealth = () => {
      apiRequest<HealthStatus>('/health')
        .then((res) => {
          if (active) setHealth(res);
        })
        .catch(() => {
          if (active) setHealth(null);
        });
    };
    fetchHealth();
    const timer = setInterval(fetchHealth, 25000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const navItems = [
    {
      label: 'Dining & Feedback',
      to: '/student',
      icon: Utensils,
      visible: true,
    },
    {
      label: 'Manager Ops',
      to: '/manager',
      icon: ChefHat,
      visible: user?.role === 'manager' || user?.role === 'admin',
    },
    {
      label: 'Admin Governance',
      to: '/admin',
      icon: Shield,
      visible: user?.role === 'admin',
    },
  ].filter((item) => item.visible);

  const mlLive = health?.mlService?.reachable ?? false;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#F3EDE3] border-r border-stoneBorder p-5">
      <div>
        <div className="flex items-center gap-3 pb-6 border-b border-stoneBorder">
          <div className="h-10 w-10 rounded-xl bg-terracotta-600 text-white flex items-center justify-center shadow-sm">
            <Utensils size={19} />
          </div>
          <div>
            <div className="font-display text-xl font-bold tracking-tight text-espresso">
              DineCast
            </div>
            <div className="text-[11px] uppercase tracking-widest text-stone-500 font-semibold">
              Campus Dining
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                  active
                    ? 'bg-espresso text-white shadow-sm'
                    : 'text-stone-700 hover:bg-[#EAE1D3] hover:text-espresso'
                }`}
              >
                <Icon size={17} />
                {item.label}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="space-y-3 pt-4 border-t border-stoneBorder">
        <div className="rounded-xl bg-surface border border-stoneBorder p-3">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-600">
            <span className="flex items-center gap-1.5">
              <Activity size={14} className={mlLive ? 'text-sage-600' : 'text-amber-600'} />
              Forecast & NLP
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                mlLive ? 'bg-sage-100 text-sage-700' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {mlLive ? 'ML LIVE' : 'FALLBACK'}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-stone-500 leading-snug">
            {mlLive
              ? 'FastAPI Scikit-Learn models online.'
              : 'ML offline — SQL averages & rule NLP active.'}
          </p>
        </div>

        {user && (
          <div className="rounded-xl bg-surface border border-stoneBorder p-3">
            <div className="text-xs font-bold text-espresso truncate">{user.name}</div>
            <div className="text-[11px] text-stone-500 truncate">{user.email}</div>
            <div className="mt-2 flex items-center justify-between">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-terracotta-50 text-terracotta-700 text-[11px] font-semibold uppercase tracking-wider">
                {user.role}
              </span>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 hover:text-terracotta-700"
              >
                <LogOut size={13} />
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-canvas text-espresso">
      {/* Desktop Rail */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 h-full relative z-10">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation"
            className="flex-1 bg-black/30"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 bg-[#F3EDE3]/95 backdrop-blur border-b border-stoneBorder">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-terracotta-600 text-white flex items-center justify-center">
              <Utensils size={16} />
            </div>
            <span className="font-display font-bold text-lg">DineCast</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="p-2 rounded-lg border border-stoneBorder bg-surface"
          >
            {mobileOpen ? <X size={18} /> : <MenuIcon size={18} />}
          </button>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
