import { useState } from 'react';
export default function AiPanel({ workspaceId, sessionId }) {
  const [data, setData] = useState(null);
  async function run() {
    const res = await fetch(`/api/${workspaceId}/sessions/${sessionId}/ai-review`, { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
    setData(await res.json());
  }
  return <div className="p-4 border"><button onClick={run} className="bg-emerald-600 text-white p-2">Run AI Review</button>{data && <pre className="mt-2 text-xs">{JSON.stringify(data, null, 2)}</pre>}</div>;
}
