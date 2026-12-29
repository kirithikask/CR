import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';

const DEMO_EMAIL = 'demo@example.com';
const DEMO_PASSWORD = 'password123';
const DEMO_REVIEWER_EMAIL = 'reviewer@example.com';

function useApiHealth() {
  const [health, setHealth] = useState({ state: 'checking' });
  useEffect(() => {
    let cancelled = false;
    let timer;
    async function check() {
      const started = performance.now();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch('/api/health', { signal: controller.signal });
        if (!res.ok) throw new Error('Unhealthy');
        const data = await res.json();
        if (!cancelled) {
          setHealth({
            state: 'awake',
            ms: Math.round(performance.now() - started),
            uptime: data.uptime,
            db: data.db,
          });
        }
      } catch {
        if (!cancelled) setHealth({ state: 'down' });
      } finally {
        clearTimeout(timeout);
        if (!cancelled) timer = setTimeout(check, 15000);
      }
    }
    check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);
  return health;
}

function HealthBadge({ health }) {
  const styles =
    health.state === 'awake'
      ? 'border-pine/30 bg-pine/10 text-pine'
      : health.state === 'down'
        ? 'border-amber/40 bg-amber/10 text-amber'
        : 'border-line bg-white text-muted';
  const dot =
    health.state === 'awake'
      ? 'bg-pine'
      : health.state === 'down'
        ? 'bg-amber animate-pulse'
        : 'bg-muted/50 animate-pulse';
  const label =
    health.state === 'awake'
      ? `API awake · ${health.ms} ms`
      : health.state === 'down'
        ? 'API waking up — retrying'
        : 'Checking API…';
  const title =
    health.state === 'awake'
      ? `Backend responded in ${health.ms} ms. Uptime ${health.uptime}s. Database ${health.db}.`
      : health.state === 'down'
        ? 'No response from /api/health yet. Free-tier backends can take a moment to wake.'
        : 'Pinging the backend health endpoint.';
  return (
    <span
      title={title}
      aria-live="polite"
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] ${styles}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

function BrandMark({ dark = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={`grid h-8 w-8 place-items-center rounded-[6px] border font-mono text-[13px] font-semibold ${
          dark ? 'border-white/25 bg-white/10 text-white' : 'border-ink bg-ink text-white'
        }`}
        aria-hidden="true"
      >
        {'//'}
      </span>
      <span
        className={`font-display text-lg font-semibold tracking-tight ${
          dark ? 'text-white' : 'text-ink'
        }`}
      >
        Draftline
      </span>
    </div>
  );
}

export default function Login() {
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState(searchParams.get('mode') === 'register' ? 'register' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoFilled, setDemoFilled] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const submitRef = useRef(null);
  const navigate = useNavigate();
  const { login } = useAuth();
  const health = useApiHealth();

  function switchMode(next) {
    setMode(next);
    setError('');
  }

  function fillDemo() {
    setMode('login');
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASSWORD);
    setError('');
    setDemoFilled(true);
    submitRef.current?.focus();
  }

  async function loginAsDemoReviewer() {
    if (demoBusy) return;
    setError('');
    setDemoBusy(true);
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: { email: DEMO_REVIEWER_EMAIL, password: DEMO_PASSWORD },
        token: '',
      });
      login(data.token, data.user);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(
        err.message === 'Failed to fetch'
          ? 'Could not reach the API. It may be waking up — try again in a moment.'
          : err.message
      );
    } finally {
      setDemoBusy(false);
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (mode === 'register' && !name.trim()) {
      setError('Enter your name to create an account.');
      return;
    }
    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }
    setSubmitting(true);
    try {
      const path = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        mode === 'register'
          ? { name: name.trim(), email: email.trim(), password }
          : { email: email.trim(), password };
      const data = await api(path, { method: 'POST', body, token: '' });
      login(data.token, data.user);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(
        err.message === 'Failed to fetch'
          ? 'Could not reach the API. It may be waking up — try again in a moment.'
          : err.message
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-paper lg:grid lg:grid-cols-[1.05fr_0.95fr]">
      <aside className="relative hidden overflow-hidden bg-ink text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="blueprint-grid-dark absolute inset-0 opacity-70" aria-hidden="true" />
        <div
          className="absolute -right-24 top-24 h-72 w-72 rounded-full border border-white/10"
          aria-hidden="true"
        />
        <div className="relative">
          <BrandMark dark />
        </div>

        <div className="relative max-w-[34rem]">
          <p className="mb-5 font-mono text-xs text-white/55">
            Code &amp; architecture review, in one room
          </p>
          <h1 className="font-display text-[3.4rem] font-semibold leading-[1.02] tracking-tight">
            Review the diff.
            <br />
            Settle the decision.
            <br />
            Keep the record.
          </h1>
          <p className="mt-6 max-w-[30rem] text-[15px] leading-relaxed text-white/70">
            Line-anchored threads for your team, an AI risk audit that respects the daily token
            budget, and an architecture decision record written from the threads you resolve.
          </p>

          <div className="mt-10 max-w-[30rem] rounded-[8px] border border-white/15 bg-white/[0.04] p-4 font-mono text-[12px] leading-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-2 text-white/45">
              <span>orders.service.js</span>
              <span>diff · proposed</span>
            </div>
            <div className="mt-3 flex gap-3 text-white/35">
              <span className="w-6 shrink-0 text-right">12</span>
              <span className="text-vermilion/90 line-through decoration-vermilion/50">
                const user = await User.findById(req.params.userId);
              </span>
            </div>
            <div className="flex gap-3">
              <span className="w-6 shrink-0 text-right text-white/35">13</span>
              <span className="bg-pine/25 px-1 text-[#9be3c6]">
                const user = await User.findById(req.user.id);
              </span>
            </div>
            <div className="mt-3 flex gap-3 border-t border-white/10 pt-3 text-white/60">
              <span className="shrink-0 rounded-full border border-cobalt/60 bg-cobalt/30 px-2 py-0.5 text-[10px] leading-4 text-white">
                L12–L13
              </span>
              <span>Riya: keep the lookup scoped to the session user.</span>
            </div>
          </div>
        </div>

        <div className="relative space-y-2 border-t border-white/15 pt-5 font-mono text-[11px] text-white/55">
          <p>Threads anchored to exact line ranges</p>
          <p>AI risk audit with a visible daily token budget</p>
          <p>ADR markdown synthesized from resolved threads</p>
        </div>
      </aside>

      <main className="relative flex min-h-screen flex-col px-5 py-7 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between gap-3 lg:justify-end">
          <div className="lg:hidden">
            <BrandMark />
          </div>
          <HealthBadge health={health} />
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="panel hard-shadow w-full max-w-[27rem] rounded-[10px] p-7 sm:p-8">
            <div className="mb-6">
              <h2 className="font-display text-[1.9rem] font-semibold leading-tight tracking-tight">
                {mode === 'login' ? 'Sign in to your workspace' : 'Create your account'}
              </h2>
              <p className="mt-1.5 text-sm text-muted">
                {mode === 'login'
                  ? 'Pick up your review sessions where the team left them.'
                  : 'You will be able to create a workspace on the next screen.'}
              </p>
            </div>

            <div
              className="mb-6 grid grid-cols-2 rounded-[7px] border border-line bg-white p-1"
              role="tablist"
              aria-label="Authentication mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`rounded-[5px] px-3 py-2 text-sm font-medium transition ${
                  mode === 'login' ? 'bg-ink text-white' : 'text-muted hover:text-ink'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`rounded-[5px] px-3 py-2 text-sm font-medium transition ${
                  mode === 'register' ? 'bg-ink text-white' : 'text-muted hover:text-ink'
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={submit} className="space-y-4" noValidate>
              {mode === 'register' && (
                <div>
                  <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-ink">
                    Name
                  </label>
                  <input
                    id="name"
                    name="name"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ada Lovelace"
                    className="w-full rounded-[6px] border border-line bg-white px-3.5 py-2.5 text-[15px] text-ink placeholder:text-muted/55 focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                  />
                </div>
              )}

              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-ink">
                  Email
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setDemoFilled(false);
                  }}
                  placeholder="you@team.dev"
                  className="w-full rounded-[6px] border border-line bg-white px-3.5 py-2.5 text-[15px] text-ink placeholder:text-muted/55 focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-ink">
                  Password
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setDemoFilled(false);
                  }}
                  placeholder={mode === 'register' ? 'At least 6 characters' : 'Your password'}
                  className="w-full rounded-[6px] border border-line bg-white px-3.5 py-2.5 text-[15px] text-ink placeholder:text-muted/55 focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-[6px] border border-vermilion/35 bg-vermilion/[0.07] px-3 py-2.5 text-sm text-vermilion"
                >
                  {error}
                </p>
              )}

              <button
                ref={submitRef}
                type="submit"
                disabled={submitting}
                className="w-full rounded-[6px] bg-cobalt px-4 py-2.5 text-[15px] font-semibold text-white transition hover:bg-cobalt-dark disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? mode === 'login'
                    ? 'Signing in…'
                    : 'Creating account…'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create account'}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-line" />
              <span className="font-mono text-[11px] text-muted">or</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <button
              type="button"
              onClick={fillDemo}
              className="w-full rounded-[6px] border border-dashed border-cobalt/50 bg-cobalt/[0.04] px-4 py-2.5 text-sm font-medium text-cobalt transition hover:bg-cobalt/[0.09]"
            >
              Demo login
            </button>
            <p className="mt-2 text-center font-mono text-[11px] text-muted">
              {demoFilled
                ? 'Demo credentials filled — press Sign in to enter.'
                : 'Fills demo@example.com / password123 in one click.'}
            </p>

            <button
              type="button"
              onClick={loginAsDemoReviewer}
              disabled={demoBusy}
              className="mt-3 w-full rounded-[6px] border border-ink bg-ink px-4 py-2.5 text-sm font-medium text-white transition hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {demoBusy ? 'Signing in as reviewer…' : 'Login as Demo Reviewer'}
            </button>
            <p className="mt-2 text-center font-mono text-[11px] text-muted">
              Opens the seeded workspace with the buggy webhook controller ready for AI review.
            </p>
          </div>
        </div>

        <p className="text-center font-mono text-[11px] text-muted lg:text-left">
          Draftline · collaborative code &amp; architecture review
        </p>
      </main>
    </div>
  );
}
