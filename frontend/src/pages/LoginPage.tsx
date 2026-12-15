import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, KeyRound, ShieldCheck, Sparkles, Utensils } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { Mess, UserRole } from '../types';

const DEMO_ACCOUNTS: Array<{
  label: string;
  role: UserRole;
  email: string;
  password: string;
  note: string;
}> = [
  {
    label: 'Student',
    role: 'student',
    email: 'ananya@dinecast.edu',
    password: 'DineCast@123',
    note: 'Saffron Hall • Menus & anonymous reviews',
  },
  {
    label: 'Mess Manager',
    role: 'manager',
    email: 'manager.saffron@dinecast.edu',
    password: 'DineCast@123',
    note: 'Saffron Hall • Turnout ML, menus, waste CSV',
  },
  {
    label: 'Campus Admin',
    role: 'admin',
    email: 'admin@dinecast.edu',
    password: 'DineCast@123',
    note: 'All Halls • Mess setup, managers & audit logs',
  },
];

function homeRouteForRole(role: UserRole): string {
  if (role === 'admin') return '/admin';
  if (role === 'manager') return '/manager';
  return '/student';
}

export function LoginPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [messId, setMessId] = useState<string>('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [messes, setMesses] = useState<Mess[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate(homeRouteForRole(user.role), { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    apiRequest<{ messes: Mess[] }>('/messes')
      .then((res) => {
        setMesses(res.messes);
        if (res.messes.length > 0) {
          setMessId(String(res.messes[0].id));
        }
      })
      .catch(() => {
        // Mess list optional on initial screen if backend isn't up yet
      });
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const loggedIn = await login(email, password);
        navigate(homeRouteForRole(loggedIn.role), { replace: true });
      } else {
        if (!otpSent) {
          const result = await apiRequest<{ message: string }>('/auth/register/send-code', {
            method: 'POST',
            body: JSON.stringify({ email }),
          });
          setOtpSent(true);
          setNotice(result.message);
          return;
        }

        const created = await register({
          name,
          email,
          password,
          otp,
          messId: messId ? Number(messId) : null,
        });
        navigate(homeRouteForRole(created.role), { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  function applyDemo(acc: (typeof DEMO_ACCOUNTS)[number]) {
    setMode('login');
    setEmail(acc.email);
    setPassword(acc.password);
    setError(null);
  }

  return (
    <div className="min-h-screen bg-canvas grid lg:grid-cols-12">
      {/* Left Editorial Hero */}
      <section className="lg:col-span-7 bg-[#F3EDE3] border-b lg:border-b-0 lg:border-r border-stoneBorder p-8 sm:p-12 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-terracotta-600 text-white shadow-sm">
              <Utensils size={22} strokeWidth={2.2} />
            </div>
            <div>
              <div className="font-display text-2xl font-bold tracking-tight text-espresso">
                DineCast
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-500">
                Campus Dining
              </div>
            </div>
          </div>

          <h1 className="mt-8 font-display text-4xl sm:text-5xl font-bold tracking-tight text-espresso leading-[1.1]">
            Smarter kitchens, honest student voices, zero wasted plates.
          </h1>

          <p className="mt-5 text-base sm:text-lg text-stone-600 max-w-xl leading-relaxed">
            <strong>DineCast</strong> connects campus dining halls, Hinglish/English sentiment
            intelligence, and ML turnout forecasting with automatic SQL fallbacks.
          </p>

          <div className="mt-8 grid sm:grid-cols-2 gap-4 max-w-2xl">
            <div className="rounded-2xl bg-surface border border-stoneBorder p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-espresso">
                <ShieldCheck size={16} className="text-sage-600" />
                Zero-Trace Anonymous Mode
              </div>
              <p className="mt-1.5 text-xs text-stone-500 leading-relaxed">
                Students can toggle anonymous mode so feedback rows store{' '}
                <code className="font-mono text-stone-700">user_id = NULL</code>.
              </p>
            </div>
            <div className="rounded-2xl bg-surface border border-stoneBorder p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-espresso">
                <Sparkles size={16} className="text-terracotta-600" />
                Resilient Turnout & NLP
              </div>
              <p className="mt-1.5 text-xs text-stone-500 leading-relaxed">
                FastAPI Scikit-Learn models with circuit-breaker fallback to SQL averages.
              </p>
            </div>
          </div>
        </div>

        {/* Demo Quick-Fill */}
        <div className="mt-10 pt-6 border-t border-stoneBorder">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-500 mb-3">
            <KeyRound size={14} className="text-terracotta-600" />
            Quick-Fill Demo Accounts (Password: DineCast@123)
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => applyDemo(acc)}
                className="text-left rounded-xl bg-surface hover:bg-terracotta-50/70 border border-stoneBorder hover:border-terracotta-500/50 p-3 transition-all"
              >
                <div className="text-xs font-bold text-terracotta-700">{acc.label}</div>
                <div className="mt-0.5 text-[11px] font-mono text-stone-700 truncate">
                  {acc.email}
                </div>
                <div className="mt-1 text-[11px] text-stone-500 leading-snug">{acc.note}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Right Auth Form */}
      <section className="lg:col-span-5 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md rounded-3xl bg-surface border border-stoneBorder p-7 sm:p-8 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-espresso">
                {mode === 'login' ? 'Welcome back' : 'Student sign up'}
              </h2>
              <p className="text-xs text-stone-500 mt-1">
                {mode === 'login'
                  ? 'Sign in to access your role workspace.'
                  : 'We’ll email you a code. Your account is created after you verify it.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F3EDE3] border border-stoneBorder mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setOtpSent(false);
                setOtp('');
                setError(null);
                setNotice(null);
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-all ${
                mode === 'login' ? 'bg-surface text-espresso shadow-sm' : 'text-stone-600'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setOtpSent(false);
                setOtp('');
                setError(null);
                setNotice(null);
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-all ${
                mode === 'register' ? 'bg-surface text-espresso shadow-sm' : 'text-stone-600'
              }`}
            >
              Register Student
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-4 rounded-xl bg-sage-50 border border-sage-100 px-3.5 py-2.5 text-xs font-medium text-sage-700">
              {notice}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Arav Mehta"
                  className="w-full rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-terracotta-500/30 focus:border-terracotta-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Email used during registration
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                  readOnly={mode === 'register' && otpSent}
                placeholder="you@dinecast.edu"
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-terracotta-500/30 focus:border-terracotta-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-terracotta-500/30 focus:border-terracotta-600"
              />
            </div>

            {mode === 'register' && messes.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Primary Dining Hall
                </label>
                <select
                  value={messId}
                  onChange={(e) => setMessId(e.target.value)}
                  className="w-full rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-terracotta-500/30 focus:border-terracotta-600"
                >
                  {messes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.location})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mode === 'register' && otpSent && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Six-digit email verification code
                </label>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full rounded-xl border border-stoneBorder bg-canvas px-3.5 py-2.5 text-sm tracking-[0.3em] focus:outline-none focus:ring-2 focus:ring-terracotta-500/30 focus:border-terracotta-600"
                />
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    setNotice(null);
                    setSubmitting(true);
                    try {
                      const result = await apiRequest<{ message: string }>(
                        '/auth/register/send-code',
                        { method: 'POST', body: JSON.stringify({ email }) }
                      );
                      setNotice(result.message);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Could not resend the code');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  disabled={submitting}
                  className="mt-2 text-xs font-semibold text-terracotta-700 hover:text-terracotta-800 disabled:opacity-60"
                >
                  Resend code
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-terracotta-600 hover:bg-terracotta-700 disabled:opacity-60 text-white font-semibold text-sm py-3 transition-colors shadow-sm"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign In to DineCast'
                  : otpSent
                    ? 'Verify & Create Account'
                    : 'Send Email Verification Code'}
              <ArrowRight size={16} />
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
