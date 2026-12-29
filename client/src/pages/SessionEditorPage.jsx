import { useRef, useState } from 'react';
import { DiffEditor } from '@monaco-editor/react';
import AiPanel from '../components/AiPanel.jsx';
import AdrView from '../components/AdrView.jsx';

export default function SessionEditorPage() {
  const originalRef = useRef(null);
  const modifiedRef = useRef(null);
  const [tab, setTab] = useState('threads');
  const [baseCode, setBaseCode] = useState('function a() {}\n');
  const [modifiedCode, setModifiedCode] = useState('function a() { console.log(1); }\n');
  const [adr, setAdr] = useState('');
  function saveSnapshot() {
    const b = originalRef.current?.getValue();
    const m = modifiedRef.current?.getValue();
    console.log('snapshot', b, m);
  }
  return (
    <div className="h-screen flex flex-col bg-slate-950 text-white">
      <header className="flex items-center gap-4 p-3 border-b border-white/10">
        <a href="/dashboard" className="text-indigo-400">Back</a>
        <h1 className="font-bold">Session</h1>
        <div className="ml-auto flex gap-2">
          <button onClick={saveSnapshot} className="px-3 py-1 bg-indigo-600 rounded">Save Snapshot</button>
          <button onClick={()=>setTab('ai')} className="px-3 py-1 bg-emerald-600 rounded">Run AI Diff Review</button>
          <button onClick={()=>setTab('adr')} className="px-3 py-1 bg-purple-600 rounded">Generate ADR</button>
        </div>
      </header>
      <div className="flex-1 flex">
        <div className="w-[70%]">
          <DiffEditor original={baseCode} modified={modifiedCode} height="100%" onMount={(e)=>{originalRef.current=e.getOriginalEditor();modifiedRef.current=e.getModifiedEditor();}} />
        </div>
        <div className="w-[30%] border-l border-white/10 flex flex-col">
          <div className="flex border-b border-white/10">
            {['threads','ai','adr'].map(t=>(<button key={t} onClick={()=>setTab(t)} className={`flex-1 p-2 ${tab===t?'bg-white/10':''}`}>{t}</button>))}
          </div>
          <div className="flex-1 overflow-auto p-3">
            {tab==='threads' && <p className="text-slate-400">Thread cards here.</p>}
            {tab==='ai' && <AiPanel workspaceId="ws" sessionId="s" />}
            {tab==='adr' && <AdrView adr={adr} />}
          </div>
        </div>
      </div>
    </div>
  );
}
