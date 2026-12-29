import { useState } from 'react';
export default function Register({ onRegister }) {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  async function submit(e) {
    e.preventDefault();
    const res = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, password }) });
    const data = await res.json();
    if (data.token) onRegister(data.token);
  }
  return (
    <form onSubmit={submit} className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900">
      <div className="w-full max-w-md bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-8 shadow-2xl">
        <h1 className="text-3xl font-bold text-white mb-6">Create account</h1>
        <input value={name} onChange={e=>setName(e.target.value)} placeholder="Name" className="w-full mb-3 px-4 py-3 rounded-lg bg-white/10 text-white placeholder-slate-400 border border-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        <input value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email" className="w-full mb-3 px-4 py-3 rounded-lg bg-white/10 text-white placeholder-slate-400 border border-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        <input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password" className="w-full mb-4 px-4 py-3 rounded-lg bg-white/10 text-white placeholder-slate-400 border border-white/10 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        <button className="w-full py-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition">Register</button>
      </div>
    </form>
  );
}
