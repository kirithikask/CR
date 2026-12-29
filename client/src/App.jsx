import { useEffect, useState } from 'react';

export default function App() {
  const [health, setHealth] = useState({ status: 'checking', uptime: null });

  useEffect(() => {
    let active = true;

    async function checkHealth() {
      try {
        const res = await fetch('/api/health');
        if (!res.ok) throw new Error('Health check failed');

        const data = await res.json();
        if (active && data.ok) {
          setHealth({ status: 'connected', uptime: data.uptime });
        }
      } catch {
        if (active) {
          setHealth({ status: 'offline', uptime: null });
        }
      }
    }

    checkHealth();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="h-3 w-3 rounded-sm bg-indigo-500 inline-block" />
          <h1 className="font-semibold tracking-tight text-slate-100">
            CodeReview<span className="text-indigo-400">.io</span>
          </h1>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono bg-slate-900 border border-slate-800 px-3 py-1.5 rounded-full">
          <span
            className={`h-2 w-2 rounded-full ${
              health.status === 'connected'
                ? 'bg-emerald-400'
                : health.status === 'checking'
                ? 'bg-amber-400 animate-pulse'
                : 'bg-rose-500'
            }`}
          />
          <span className="text-slate-300">
            API: {health.status}
            {health.uptime !== null ? ` (${health.uptime}s)` : ''}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full border border-slate-800 bg-slate-900/60 rounded-xl p-6 text-center space-y-3">
          <h2 className="text-lg font-medium text-slate-100">
            Collaborative Code &amp; Architecture Workspace
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Base monorepo initialized. Ready for workspace authentication, diff views, and real-time review threads.
          </p>
        </div>
      </main>
    </div>
  );
}