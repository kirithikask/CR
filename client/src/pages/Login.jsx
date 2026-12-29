import { useState } from 'react';
export default function Login({ onLogin }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  async function submit(e) {
    e.preventDefault();
    const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const data = await res.json();
    if (data.token) onLogin(data.token);
  }
  return <form onSubmit={submit} className="p-6 space-y-2"><input value={email} onChange={e=>setEmail(e.target.value)} placeholder="email" className="border p-2 w-full" /><input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="password" className="border p-2 w-full" /><button className="bg-indigo-600 text-white p-2 w-full">Login</button></form>;
}
