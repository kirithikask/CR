import { useState, useEffect } from 'react';
export default function Dashboard() {
  const [workspaces, setWorkspaces] = useState([]);
  useEffect(() => { fetch('/api/workspaces', { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }).then(r=>r.json()).then(setWorkspaces); }, []);
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white p-8">
      <h2 className="text-3xl font-bold mb-6">Workspaces</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {workspaces.map(w=>(
          <div key={w._id} className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6 hover:scale-[1.02] transition">
            <h3 className="text-xl font-semibold">{w.name}</h3>
          </div>
        ))}
      </div>
    </div>
  );
}
