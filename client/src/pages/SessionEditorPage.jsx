import { useRef, useState } from 'react';
import { DiffEditor } from '@monaco-editor/react';

export default function SessionEditorPage() {
  const originalRef = useRef(null);
  const modifiedRef = useRef(null);
  const [baseCode, setBaseCode] = useState('function a() {}\n');
  const [modifiedCode, setModifiedCode] = useState('function a() { console.log(1); }\n');

  function saveSnapshot() {
    const b = originalRef.current?.getValue();
    const m = modifiedRef.current?.getValue();
    console.log('snapshot', b, m);
  }

  return (
    <div className="h-screen flex flex-col">
      <button onClick={saveSnapshot} className="p-2 bg-indigo-600 text-white">Save Snapshot</button>
      <DiffEditor
        original={baseCode}
        modified={modifiedCode}
        onMount={(editor) => {
          originalRef.current = editor.getOriginalEditor();
          modifiedRef.current = editor.getModifiedEditor();
        }}
        height="100%"
      />
    </div>
  );
}
