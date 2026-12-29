import { useState, useEffect } from 'react';
export default function Dashboard() {
  const [workspaces, setWorkspaces] = useState([]);
  useEffect(() => { fetch('/api/workspaces', { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }).then(r=>r.json()).then(setWorkspaces); }, []);
  return <div className="p-6"><h2 className="text-xl font-bold mb-4">Workspaces</h2><ul>{workspaces.map(w=>(<li key={w._id} className="border p-2 mb-2">{w.name}</li>))}</ul></div>;
}
