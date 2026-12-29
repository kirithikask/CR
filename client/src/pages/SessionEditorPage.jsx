import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DiffEditor } from '@monaco-editor/react';
import { io } from 'socket.io-client';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Avatar from '../components/Avatar.jsx';
import ThreadsPanel from '../components/ThreadsPanel.jsx';
import AiPanel from '../components/AiPanel.jsx';
import AdrView from '../components/AdrView.jsx';

const LANGUAGES = [
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'java', label: 'Java' },
];

const EDITOR_OPTIONS = {
  renderSideBySide: true,
  minimap: { enabled: false },
  fontSize: 13,
  lineHeight: 21,
  fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
  scrollBeyondLastLine: false,
  automaticLayout: true,
  padding: { top: 14, bottom: 14 },
  renderOverviewRuler: false,
  overviewRulerBorder: false,
  wordWrap: 'on',
  diffWordWrap: 'on',
  fixedOverflowWidgets: true,
  smoothScrolling: true,
  scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
};

const MONACO_THEME = {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '7A8798', fontStyle: 'italic' },
    { token: 'keyword', foreground: '1B4FD8' },
    { token: 'string', foreground: '147A5B' },
    { token: 'number', foreground: 'B7791F' },
  ],
  colors: {
    'editor.background': '#FBFCFE',
    'editor.foreground': '#101A28',
    'editorLineNumber.foreground': '#94A0B0',
    'editorLineNumber.activeForeground': '#1B4FD8',
    'editor.lineHighlightBackground': '#EEF3FF',
    'editor.selectionBackground': '#C7D5FF',
    'editor.inactiveSelectionBackground': '#DCE5FA',
    'editorGutter.background': '#F4F6FA',
    'diffEditor.insertedTextBackground': '#B7E4C780',
    'diffEditor.removedTextBackground': '#F4B6A880',
    'diffEditor.insertedLineBackground': '#E6F4EC',
    'diffEditor.removedLineBackground': '#FBEAE5',
    'scrollbarSlider.background': '#D5DCE6',
    'editorWidget.background': '#FFFFFF',
    'editorWidget.border': '#D5DCE6',
  },
};

function rangeLabel(startLine, endLine) {
  return startLine === endLine ? `${startLine}` : `${startLine}–${endLine}`;
}

const THREAD_LINE_CLASS = {
  OPEN: 'thread-line-open',
  NEEDS_CHANGE: 'thread-line-needs-change',
  RESOLVED: 'thread-line-resolved',
};

const THREAD_GUTTER_CLASS = {
  OPEN: 'thread-line-gutter-open',
  NEEDS_CHANGE: 'thread-line-gutter-needs-change',
  RESOLVED: 'thread-line-gutter-resolved',
};

export default function SessionEditorPage() {
  const { workspaceId, sessionId } = useParams();
  const { token, user, logout } = useAuth();

  const [workspace, setWorkspace] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [tab, setTab] = useState('threads');
  const [baseCode, setBaseCode] = useState('');
  const [modifiedCode, setModifiedCode] = useState('');
  const [language, setLanguage] = useState('javascript');
  const [dirty, setDirty] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [saveError, setSaveError] = useState('');

  const [presence, setPresence] = useState([]);
  const [socketState, setSocketState] = useState('connecting');
  const [typingByThread, setTypingByThread] = useState({});
  const [snapshotNotice, setSnapshotNotice] = useState(null);
  const [editorReady, setEditorReady] = useState(false);

  const [selection, setSelection] = useState(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState('');
  const [activeThreadId, setActiveThreadId] = useState(null);

  const [ai, setAi] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const [adr, setAdr] = useState('');
  const [adrLoading, setAdrLoading] = useState(false);
  const [adrError, setAdrError] = useState('');

  const originalEditorRef = useRef(null);
  const modifiedEditorRef = useRef(null);
  const monacoRef = useRef(null);
  const decorationRef = useRef(null);
  const threadDecorationsRef = useRef({ base: null, modified: null });
  const disposablesRef = useRef([]);
  const selectionRef = useRef(null);
  const noticeTimerRef = useRef(null);
  const canEditRef = useRef(false);
  const socketRef = useRef(null);
  const typingTimersRef = useRef(new Map());
  const lastTypingRef = useRef(new Map());

  const isViewer = workspace?.myRole === 'VIEWER';
  const canEdit = workspace?.myRole === 'OWNER' || workspace?.myRole === 'REVIEWER';
  canEditRef.current = canEdit;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    Promise.all([api(`/api/workspaces/${workspaceId}`), api(`/api/sessions/${sessionId}`)])
      .then(([ws, sess]) => {
        if (cancelled) return;
        if (String(sess.workspaceId) !== String(workspaceId)) {
          setLoadError('This session does not belong to the selected workspace.');
          return;
        }
        setWorkspace(ws);
        setSession(sess);
        setBaseCode(sess.baseCode || '');
        setModifiedCode(sess.modifiedCode || '');
        setLanguage(sess.language || 'javascript');
        setAdr(sess.adrDraft || '');
        setDirty(false);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401) logout();
        else setLoadError(err.message || 'Could not open this session.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, sessionId, logout]);

  useEffect(() => {
    const typingTimers = typingTimersRef.current;
    return () => {
      clearTimeout(noticeTimerRef.current);
      typingTimers.forEach((timer) => clearTimeout(timer));
      typingTimers.clear();
      disposablesRef.current.forEach((d) => d?.dispose?.());
      disposablesRef.current = [];
      decorationRef.current?.clear?.();
      threadDecorationsRef.current.base?.clear?.();
      threadDecorationsRef.current.modified?.clear?.();
      threadDecorationsRef.current = { base: null, modified: null };
    };
  }, []);

  const emitTyping = useCallback(
    (threadId) => {
      const socket = socketRef.current;
      if (!socket?.connected) return;
      const key = String(threadId);
      const now = Date.now();
      if (now - (lastTypingRef.current.get(key) || 0) < 1200) return;
      lastTypingRef.current.set(key, now);
      socket.emit('thread:typing', { sessionId, threadId: key });
    },
    [sessionId]
  );

  // Gutter decorations: every anchored thread is highlighted by status on its pane.
  useEffect(() => {
    if (!editorReady) return;
    const monaco = monacoRef.current;
    if (!monaco) return;
    const threads = session?.threads || [];
    for (const pane of ['base', 'modified']) {
      const editor = pane === 'base' ? originalEditorRef.current : modifiedEditorRef.current;
      if (!editor) continue;
      const decorations = threads
        .filter((t) => (t.pane === 'base' ? 'base' : 'modified') === pane && t.startLine >= 1)
        .map((t) => ({
          range: new monaco.Range(t.startLine, 1, Math.max(t.startLine, t.endLine || t.startLine), 1),
          options: {
            isWholeLine: true,
            className: THREAD_LINE_CLASS[t.status] || THREAD_LINE_CLASS.OPEN,
            linesDecorationsClassName:
              THREAD_GUTTER_CLASS[t.status] || THREAD_GUTTER_CLASS.OPEN,
          },
        }));
      if (typeof editor.createDecorationsCollection === 'function') {
        if (!threadDecorationsRef.current[pane]) {
          threadDecorationsRef.current[pane] = editor.createDecorationsCollection(decorations);
        } else {
          threadDecorationsRef.current[pane].set(decorations);
        }
      }
    }
  }, [session?.threads, editorReady]);

  const showNotice = useCallback((message) => {
    setSaveNotice(message);
    clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setSaveNotice(''), 2600);
  }, []);

  const upsertThread = useCallback((thread) => {
    if (!thread?._id) return;
    setSession((prev) => {
      if (!prev) return prev;
      const threads = prev.threads || [];
      const idx = threads.findIndex((t) => String(t._id) === String(thread._id));
      const next =
        idx >= 0
          ? threads.map((t, i) => (i === idx ? { ...t, ...thread } : t))
          : [...threads, thread];
      return { ...prev, threads: next };
    });
  }, []);

  // Socket.io presence and real-time thread/ADR updates
  useEffect(() => {
    if (!token || !sessionId) return undefined;
    const socket = io('/', {
      auth: { token },
      path: '/socket.io',
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;
    setSocketState('connecting');

    socket.on('connect', () => {
      setSocketState('online');
      socket.emit('session:join', { sessionId }, (res) => {
        if (res?.ok) {
          setPresence(res.users || []);
        } else {
          setSocketState('error');
        }
      });
    });
    socket.on('disconnect', () => setSocketState('offline'));
    socket.on('connect_error', () => setSocketState('error'));
    socket.on('presence:update', (payload) => {
      if (String(payload?.sessionId) === String(sessionId)) setPresence(payload.users || []);
    });
    socket.on('thread:created', (payload) => {
      if (String(payload?.sessionId) === String(sessionId)) upsertThread(payload.thread);
    });
    socket.on('thread:replied', (payload) => {
      if (String(payload?.sessionId) === String(sessionId)) upsertThread(payload.thread);
    });
    socket.on('thread:updated', (payload) => {
      if (String(payload?.sessionId) === String(sessionId)) upsertThread(payload.thread);
    });
    socket.on('session:updated', (payload) => {
      if (String(payload?.sessionId) !== String(sessionId)) return;
      if (payload.language) setLanguage(payload.language);
      setSession((prev) =>
        prev
          ? {
              ...prev,
              ...(payload.language ? { language: payload.language } : {}),
              ...(payload.title ? { title: payload.title } : {}),
              ...(payload.updatedAt ? { updatedAt: payload.updatedAt } : {}),
            }
          : prev
      );
    });
    socket.on('session:adr', (payload) => {
      if (String(payload?.sessionId) === String(sessionId)) setAdr(payload.adr || '');
    });
    socket.on('session:snapshot', (payload) => {
      if (String(payload?.sessionId) !== String(sessionId)) return;
      if (String(payload?.actorId) === String(user?.id)) return;
      setSnapshotNotice({
        by: payload?.actorEmail || 'A teammate',
        at: payload?.updatedAt || new Date().toISOString(),
      });
    });
    socket.on('thread:typing', (payload) => {
      if (String(payload?.sessionId) !== String(sessionId)) return;
      const threadId = payload.threadId ? String(payload.threadId) : 'general';
      const name = payload.user?.name || 'Someone';
      const key = `${threadId}:${payload.user?.id || name}`;
      setTypingByThread((prev) => {
        const existing = prev[threadId] || [];
        if (existing.includes(name)) return prev;
        return { ...prev, [threadId]: [...existing, name] };
      });
      const timers = typingTimersRef.current;
      clearTimeout(timers.get(key));
      timers.set(
        key,
        setTimeout(() => {
          timers.delete(key);
          setTypingByThread((prev) => {
            const remaining = (prev[threadId] || []).filter((n) => n !== name);
            if (remaining.length === 0) {
              const next = { ...prev };
              delete next[threadId];
              return next;
            }
            return { ...prev, [threadId]: remaining };
          });
        }, 2500)
      );
    });
    socket.on('session:error', (payload) => {
      if (payload?.message) setSocketState('error');
    });

    return () => {
      socketRef.current = null;
      setPresence([]);
      setTypingByThread({});
      socket.disconnect();
    };
  }, [token, sessionId, upsertThread, user?.id]);

  function updateSelection(next) {
    selectionRef.current = next;
    setSelection(next);
  }

  function handleEditorSelection(pane, editor) {
    if (!canEditRef.current) return;
    const sel = editor.getSelection();
    if (!sel || sel.isEmpty()) {
      if (!selectionRef.current || selectionRef.current.pane !== pane) return;
      updateSelection(null);
      setComposerOpen(false);
      setCommentText('');
      setPostError('');
      return;
    }
    const startLine = sel.startLineNumber;
    let endLine = sel.endLineNumber;
    if (sel.endColumn === 1 && endLine > startLine) endLine -= 1;
    if (startLine > endLine) return;
    updateSelection({ pane, startLine, endLine });
    setComposerOpen(false);
    setPostError('');
  }

  function handleBeforeMount(monaco) {
    monaco.editor.defineTheme('draftline', MONACO_THEME);
  }

  function handleMount(editor, monaco) {
    monacoRef.current = monaco;
    const original = editor.getOriginalEditor();
    const modified = editor.getModifiedEditor();
    originalEditorRef.current = original;
    modifiedEditorRef.current = modified;

    disposablesRef.current.forEach((d) => d?.dispose?.());
    disposablesRef.current = [
      original.onDidChangeModelContent(() => {
        setBaseCode(original.getValue());
        setDirty(true);
      }),
      modified.onDidChangeModelContent(() => {
        setModifiedCode(modified.getValue());
        setDirty(true);
      }),
      original.onDidChangeCursorSelection(() => handleEditorSelection('base', original)),
      modified.onDidChangeCursorSelection(() => handleEditorSelection('modified', modified)),
    ];
    setEditorReady(true);
  }

  function focusThread(thread) {
    setActiveThreadId(String(thread._id));
    const editor = thread.pane === 'base' ? originalEditorRef.current : modifiedEditorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const startLine = Math.max(1, thread.startLine);
    const endLine = Math.max(startLine, thread.endLine || startLine);
    const range = new monaco.Range(startLine, 1, endLine, 1);
    const options = {
      isWholeLine: true,
      className: 'review-line-highlight',
      linesDecorationsClassName: 'review-line-gutter',
    };
    decorationRef.current?.clear?.();
    if (typeof editor.createDecorationsCollection === 'function') {
      decorationRef.current = editor.createDecorationsCollection([{ range, options }]);
    } else {
      const ids = editor.deltaDecorations([], [{ range, options }]);
      decorationRef.current = { clear: () => editor.deltaDecorations(ids, []) };
    }
    editor.revealLineInCenter(startLine);
    editor.setPosition({ lineNumber: startLine, column: 1 });
    editor.focus();
  }

  async function saveSnapshot({ silent = false } = {}) {
    if (!canEditRef.current) return true;
    const nextBase = originalEditorRef.current?.getValue() ?? baseCode;
    const nextModified = modifiedEditorRef.current?.getValue() ?? modifiedCode;
    setSaving(true);
    setSaveError('');
    try {
      const updated = await api(`/api/sessions/${sessionId}`, {
        method: 'PATCH',
        body: { baseCode: nextBase, modifiedCode: nextModified, language },
      });
      setBaseCode(updated.baseCode ?? nextBase);
      setModifiedCode(updated.modifiedCode ?? nextModified);
      setLanguage(updated.language || language);
      setSession((prev) =>
        prev
          ? {
              ...prev,
              baseCode: updated.baseCode ?? nextBase,
              modifiedCode: updated.modifiedCode ?? nextModified,
              language: updated.language || language,
              updatedAt: updated.updatedAt || prev.updatedAt,
            }
          : prev
      );
      setDirty(false);
      if (!silent) showNotice('Snapshot saved');
      return true;
    } catch (err) {
      if (err.status === 401) logout();
      else setSaveError(err.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function changeLanguage(next) {
    const prev = language;
    setLanguage(next);
    if (!canEditRef.current) return;
    try {
      const updated = await api(`/api/sessions/${sessionId}`, {
        method: 'PATCH',
        body: { language: next },
      });
      setSession((prevSession) =>
        prevSession
          ? {
              ...prevSession,
              language: updated.language,
              updatedAt: updated.updatedAt || prevSession.updatedAt,
            }
          : prevSession
      );
      showNotice('Language updated');
    } catch (err) {
      setLanguage(prev);
      if (err.status === 401) logout();
      else setSaveError(err.message);
    }
  }

  async function createThreadRequest(payload) {
    const thread = await api(`/api/sessions/${sessionId}/threads`, {
      method: 'POST',
      body: payload,
    });
    upsertThread(thread);
    return thread;
  }

  async function postSelectionComment(e) {
    e.preventDefault();
    if (!selection || !commentText.trim() || posting) return;
    setPosting(true);
    setPostError('');
    try {
      const thread = await createThreadRequest({
        startLine: selection.startLine,
        endLine: selection.endLine,
        pane: selection.pane,
        text: commentText.trim(),
      });
      updateSelection(null);
      setComposerOpen(false);
      setCommentText('');
      setTab('threads');
      setActiveThreadId(String(thread._id));
      focusThread(thread);
    } catch (err) {
      if (err.status === 401) logout();
      else setPostError(err.message);
    } finally {
      setPosting(false);
    }
  }

  async function handleStatusChange(threadId, status) {
    try {
      const updated = await api(`/api/threads/${threadId}/status`, {
        method: 'PATCH',
        body: { status },
      });
      upsertThread(updated);
      return updated;
    } catch (err) {
      if (err.status === 401) logout();
      throw err;
    }
  }

  async function handleReply(threadId, text) {
    try {
      const updated = await api(`/api/threads/${threadId}/comments`, {
        method: 'POST',
        body: { text },
      });
      upsertThread(updated);
      return updated;
    } catch (err) {
      if (err.status === 401) logout();
      throw err;
    }
  }

  async function runAiReview() {
    if (aiLoading) return;
    setTab('ai');
    setAiLoading(true);
    setAiError('');
    try {
      if (canEditRef.current) {
        const saved = await saveSnapshot({ silent: true });
        if (!saved) {
          setAiError('Could not save the snapshot before running the audit.');
          return;
        }
      }
      const data = await api(`/api/${workspaceId}/sessions/${sessionId}/ai-review`, {
        method: 'POST',
      });
      setAi(data);
      if (data.tokensUsedToday != null) {
        setWorkspace((prev) =>
          prev
            ? {
                ...prev,
                tokensUsedToday: data.tokensUsedToday,
                dailyTokenLimit: data.dailyTokenLimit ?? prev.dailyTokenLimit,
              }
            : prev
        );
      }
    } catch (err) {
      if (err.status === 401) logout();
      else setAiError(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function refreshSnapshot() {
    try {
      const fresh = await api(`/api/sessions/${sessionId}`);
      setBaseCode(fresh.baseCode || '');
      setModifiedCode(fresh.modifiedCode || '');
      setLanguage(fresh.language || language);
      setSession(fresh);
      setAdr(fresh.adrDraft || '');
      setDirty(false);
      setSnapshotNotice(null);
      updateSelection(null);
      setComposerOpen(false);
      showNotice('Diff refreshed from latest snapshot');
    } catch (err) {
      if (err.status === 401) logout();
      else showNotice(err.message);
    }
  }

  async function convertRiskToThread(risk) {
    const thread = await createThreadRequest({
      startLine: risk.startLine,
      endLine: risk.endLine,
      pane: 'modified',
      text: `[AI · ${risk.category} · ${risk.severity}] ${risk.title} — ${risk.suggestion}`,
    });
    setTab('threads');
    setActiveThreadId(String(thread._id));
    focusThread(thread);
    return thread;
  }

  async function generateAdr() {
    if (adrLoading || !canEditRef.current) return;
    setTab('adr');
    setAdrLoading(true);
    setAdrError('');
    try {
      const data = await api(`/api/${workspaceId}/sessions/${sessionId}/generate-adr`, {
        method: 'POST',
      });
      setAdr(data.adr || '');
      const updatedAt = new Date().toISOString();
      setSession((prev) =>
        prev ? { ...prev, adrDraft: data.adr || '', updatedAt } : prev
      );
    } catch (err) {
      if (err.status === 401) logout();
      else setAdrError(err.message);
    } finally {
      setAdrLoading(false);
    }
  }

  const threads = session?.threads || [];
  const noDiff = baseCode === modifiedCode;
  const budgetUsed = workspace?.tokensUsedToday ?? 0;
  const budgetLimit = workspace?.dailyTokenLimit ?? 50000;
  const overBudget = budgetUsed >= budgetLimit;
  const aiDisabledReason = noDiff
    ? 'Base and proposed code are identical — edit the proposed side to create a diff before running the audit.'
    : overBudget
      ? `Daily AI token budget reached (${budgetUsed.toLocaleString()} / ${budgetLimit.toLocaleString()}) — AI reviews resume when the UTC day resets.`
      : '';
  const threadCounts = useMemo(() => {
    const counts = { open: 0, total: threads.length };
    for (const t of threads) if (t.status !== 'RESOLVED') counts.open += 1;
    return counts;
  }, [threads]);

  const displayUsers = useMemo(() => {
    if (presence.length > 0) return presence;
    if (user) return [{ id: user.id, name: user.name, email: user.email, role: workspace?.myRole }];
    return [];
  }, [presence, user, workspace?.myRole]);

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper text-ink">
        <p className="font-mono text-sm text-muted">Opening review room…</p>
      </div>
    );
  }

  if (loadError || !session || !workspace) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper px-4 text-ink">
        <div className="panel hard-shadow w-full max-w-md rounded-[10px] p-6 text-center">
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            Could not open this session
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {loadError || 'Session not found.'}
          </p>
          <Link
            to="/dashboard"
            className="mt-5 inline-block rounded-[6px] bg-cobalt px-4 py-2 text-sm font-semibold text-white hover:bg-cobalt-dark"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const isComposerOpen = composerOpen && selection && canEdit;
  const selectionLabel = selection ? rangeLabel(selection.startLine, selection.endLine) : '';

  return (
    <div className="flex min-h-screen flex-col bg-paper text-ink lg:h-screen lg:overflow-hidden">
      <header className="shrink-0 border-b border-line bg-surface">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3 lg:px-5">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-cobalt hover:underline"
          >
            <span aria-hidden="true">←</span> Back to Dashboard
          </Link>
          <span className="hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
          <div className="flex min-w-0 items-center gap-2.5">
            <h1
              className="max-w-[220px] truncate font-display text-lg font-semibold tracking-tight md:max-w-[320px]"
              title={session.title}
            >
              {session.title}
            </h1>
            <label htmlFor="session-language" className="sr-only">
              Session language
            </label>
            <select
              id="session-language"
              value={language}
              disabled={!canEdit}
              title={canEdit ? 'Change language' : 'Viewers cannot change language'}
              onChange={(e) => changeLanguage(e.target.value)}
              className="h-8 rounded-[5px] border border-line bg-white px-2 text-xs font-medium focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.value} value={lang.value}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <div className="flex items-center gap-2">
              <div className="flex -space-x-2" title={displayUsers.map((u) => `${u.name} (${u.role})`).join('\n')}>
                {displayUsers.slice(0, 4).map((u) => (
                  <Avatar key={u.id} name={u.name || u.email} size="md" />
                ))}
                {displayUsers.length > 4 && (
                  <span className="inline-grid h-8 w-8 place-items-center rounded-full border border-line bg-white font-mono text-[10px] text-muted ring-2 ring-surface">
                    +{displayUsers.length - 4}
                  </span>
                )}
              </div>
              <span
                className="font-mono text-[11px] text-muted"
                title={
                  socketState === 'online'
                    ? 'Connected to the live session room'
                    : 'Live connection is reconnecting'
                }
              >
                {socketState === 'online' ? (
                  <>
                    <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-pine align-middle" />
                    Online: {displayUsers.length}
                  </>
                ) : socketState === 'connecting' ? (
                  'Connecting…'
                ) : (
                  'Live offline'
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {dirty && (
                <span className="font-mono text-[10px] text-amber" title="Unsaved editor changes">
                  Unsaved changes
                </span>
              )}
              <button
                type="button"
                onClick={() => saveSnapshot()}
                disabled={!canEdit || saving}
                title={canEdit ? 'Save base and proposed code' : 'Viewers cannot save snapshots'}
                className="h-8 rounded-[5px] border border-ink bg-white px-3 text-xs font-semibold text-ink transition hover:bg-ink hover:text-white disabled:cursor-not-allowed disabled:border-line disabled:bg-paper disabled:text-muted"
              >
                {saving ? 'Saving…' : 'Save Snapshot'}
              </button>
              <button
                type="button"
                onClick={runAiReview}
                disabled={aiLoading || Boolean(aiDisabledReason)}
                title={aiDisabledReason || 'Audit changed lines with the AI review engine'}
                className="h-8 rounded-[5px] bg-pine px-3 text-xs font-semibold text-white transition hover:bg-[#10624a] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {aiLoading ? 'Reviewing…' : 'Run AI Diff Review'}
              </button>
              <button
                type="button"
                onClick={generateAdr}
                disabled={!canEdit || adrLoading}
                title={canEdit ? 'Generate ADR from resolved threads' : 'Viewers cannot generate ADRs'}
                className="h-8 rounded-[5px] bg-ink px-3 text-xs font-semibold text-white transition hover:bg-ink/85 disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
              >
                {adrLoading ? 'Drafting…' : 'Generate ADR'}
              </button>
            </div>
          </div>
        </div>
        {(saveError || saveNotice) && (
          <div
            className={`border-t px-4 py-1.5 font-mono text-[11px] lg:px-5 ${
              saveError
                ? 'border-vermilion/25 bg-vermilion/[0.06] text-vermilion'
                : 'border-pine/20 bg-pine/[0.06] text-pine'
            }`}
            role={saveError ? 'alert' : 'status'}
          >
            {saveError || saveNotice}
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section
          aria-label="Diff editor"
          className="relative flex h-[62vh] min-h-[400px] w-full shrink-0 flex-col border-b border-line bg-[#FBFCFE] lg:h-auto lg:min-h-0 lg:w-[70%] lg:border-b-0 lg:border-r"
        >
          {snapshotNotice && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
              <div className="hard-shadow pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-[8px] border border-cobalt bg-ink px-3 py-2 text-xs text-white">
                <span>
                  New snapshot saved by {snapshotNotice.by} — your diff may be out of date.
                </span>
                <button
                  type="button"
                  onClick={refreshSnapshot}
                  className="rounded-[5px] bg-white px-2.5 py-1 font-semibold text-cobalt transition hover:bg-highlight"
                >
                  Refresh diff
                </button>
                <button
                  type="button"
                  onClick={() => setSnapshotNotice(null)}
                  className="rounded-[5px] border border-white/30 px-2.5 py-1 text-white/80 transition hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {(selection || isComposerOpen) && canEdit && (
            <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3">
              {isComposerOpen ? (
                <form
                  onSubmit={postSelectionComment}
                  className="panel hard-shadow pointer-events-auto w-full max-w-md rounded-[10px] p-3.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-base font-semibold tracking-tight">
                        Comment on lines {selectionLabel}
                      </h2>
                      <span className="rounded-[4px] border border-line bg-paper px-1.5 py-0.5 font-mono text-[10px] text-muted">
                        {selection.pane === 'base' ? 'base' : 'proposed'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setComposerOpen(false);
                        setCommentText('');
                        setPostError('');
                      }}
                      className="rounded-[4px] border border-line bg-white px-2 py-0.5 font-mono text-[10px] text-muted hover:text-ink"
                    >
                      cancel
                    </button>
                  </div>
                  <label htmlFor="selection-comment" className="sr-only">
                    Comment on lines {selectionLabel}
                  </label>
                  <textarea
                    id="selection-comment"
                    autoFocus
                    rows={3}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setComposerOpen(false);
                        setCommentText('');
                        setPostError('');
                      }
                    }}
                    placeholder="What should change on these lines?"
                    className="mt-2.5 w-full resize-y rounded-[6px] border border-line bg-white px-3 py-2 text-sm placeholder:text-muted/55 focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                  />
                  {postError && (
                    <p role="alert" className="mt-1.5 text-xs text-vermilion">
                      {postError}
                    </p>
                  )}
                  <div className="mt-2.5 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setComposerOpen(false);
                        setCommentText('');
                        setPostError('');
                      }}
                      className="rounded-[5px] border border-line bg-white px-3 py-1.5 text-xs font-medium text-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={posting || !commentText.trim()}
                      className="rounded-[5px] bg-cobalt px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cobalt-dark disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      {posting ? 'Posting…' : 'Post thread'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="hard-shadow pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-[8px] border border-cobalt bg-cobalt px-3 py-2 text-white">
                  <span className="font-mono text-[11px] text-white/80">
                    {selection.pane === 'base' ? 'Base' : 'Proposed'} · lines {selectionLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setComposerOpen(true);
                      setPostError('');
                    }}
                    className="rounded-[5px] bg-white px-2.5 py-1 text-xs font-semibold text-cobalt transition hover:bg-highlight"
                  >
                    Comment on lines {selectionLabel}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="min-h-0 flex-1">
            <DiffEditor
              original={baseCode}
              modified={modifiedCode}
              originalLanguage={language}
              modifiedLanguage={language}
              theme="draftline"
              beforeMount={handleBeforeMount}
              onMount={handleMount}
              height="100%"
              options={{
                ...EDITOR_OPTIONS,
                readOnly: isViewer,
                originalEditable: !isViewer,
              }}
            />
          </div>
        </section>

        <aside
          aria-label="Session inspector"
          className="flex min-h-[420px] w-full flex-col bg-surface lg:min-h-0 lg:w-[30%] lg:min-w-[360px] lg:max-w-[470px]"
        >
          <div className="flex items-stretch gap-1 border-b border-line px-2 pt-1.5" role="tablist" aria-label="Inspector tabs">
            {[
              { value: 'threads', label: 'Threads', badge: threadCounts.open },
              { value: 'ai', label: 'AI audit', badge: null },
              { value: 'adr', label: 'ADR', badge: null },
            ].map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={tab === item.value}
                onClick={() => setTab(item.value)}
                className={`flex-1 border-b-2 px-2 py-2.5 text-sm font-medium transition ${
                  tab === item.value
                    ? 'border-cobalt text-ink'
                    : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {item.label}
                {item.badge ? (
                  <span className="ml-1.5 rounded-full border border-line bg-white px-1.5 py-0.5 font-mono text-[10px] text-muted">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </div>

          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-3">
            {tab === 'threads' && (
              <ThreadsPanel
                threads={threads}
                canEdit={canEdit}
                activeThreadId={activeThreadId}
                onSelect={focusThread}
                onStatusChange={handleStatusChange}
                onReply={handleReply}
                onTyping={emitTyping}
                typingByThread={typingByThread}
              />
            )}
            {tab === 'ai' && (
              <AiPanel
                result={ai}
                loading={aiLoading}
                error={aiError}
                onRun={runAiReview}
                onConvert={convertRiskToThread}
                canConvert={canEdit}
                disabledReason={aiDisabledReason}
                budget={{
                  used: workspace.tokensUsedToday,
                  limit: workspace.dailyTokenLimit,
                }}
              />
            )}
            {tab === 'adr' && (
              <AdrView
                adr={adr}
                loading={adrLoading}
                error={adrError}
                onGenerate={generateAdr}
                canGenerate={canEdit}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
