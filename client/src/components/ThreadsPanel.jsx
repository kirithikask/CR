import { useMemo, useState } from 'react';
import Avatar from './Avatar.jsx';

const STATUS_ORDER = ['OPEN', 'NEEDS_CHANGE', 'RESOLVED'];
const STATUS_META = {
  OPEN: {
    label: 'Open',
    select: 'border-amber/40 bg-amber/10 text-amber',
    card: 'border-l-amber',
  },
  NEEDS_CHANGE: {
    label: 'Needs change',
    select: 'border-vermilion/40 bg-vermilion/10 text-vermilion',
    card: 'border-l-vermilion',
  },
  RESOLVED: {
    label: 'Resolved',
    select: 'border-pine/40 bg-pine/10 text-pine',
    card: 'border-l-pine',
  },
};

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'OPEN', label: 'Open' },
  { value: 'NEEDS_CHANGE', label: 'Needs change' },
  { value: 'RESOLVED', label: 'Resolved' },
];

function lineLabel(thread) {
  return thread.startLine === thread.endLine
    ? `L${thread.startLine}`
    : `L${thread.startLine}–L${thread.endLine}`;
}

function formatTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function ThreadsPanel({
  threads = [],
  canEdit,
  activeThreadId,
  onSelect,
  onStatusChange,
  onReply,
  onTyping,
  typingByThread = {},
}) {
  const [filter, setFilter] = useState('ALL');
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState({});
  const [errors, setErrors] = useState({});

  const counts = useMemo(() => {
    const base = { ALL: threads.length, OPEN: 0, NEEDS_CHANGE: 0, RESOLVED: 0 };
    for (const t of threads) base[t.status] = (base[t.status] || 0) + 1;
    return base;
  }, [threads]);

  const visible = useMemo(() => {
    return [...threads]
      .filter((t) => filter === 'ALL' || t.status === filter)
      .sort((a, b) => a.startLine - b.startLine || (a.endLine || 0) - (b.endLine || 0));
  }, [threads, filter]);

  async function changeStatus(threadId, status) {
    setBusy((b) => ({ ...b, [threadId]: true }));
    setErrors((e) => ({ ...e, [threadId]: '' }));
    try {
      await onStatusChange(threadId, status);
    } catch (err) {
      setErrors((e) => ({ ...e, [threadId]: err.message }));
    } finally {
      setBusy((b) => ({ ...b, [threadId]: false }));
    }
  }

  async function submitReply(e, threadId) {
    e.preventDefault();
    const text = (drafts[threadId] || '').trim();
    if (!text) return;
    setBusy((b) => ({ ...b, [threadId]: true }));
    setErrors((er) => ({ ...er, [threadId]: '' }));
    try {
      await onReply(threadId, text);
      setDrafts((d) => ({ ...d, [threadId]: '' }));
    } catch (err) {
      setErrors((er) => ({ ...er, [threadId]: err.message }));
    } finally {
      setBusy((b) => ({ ...b, [threadId]: false }));
    }
  }

  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter threads by status">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="tab"
            aria-selected={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={`rounded-full border px-2.5 py-1 font-mono text-[11px] transition ${
              filter === f.value
                ? 'border-ink bg-ink text-white'
                : 'border-line bg-white text-muted hover:border-ink hover:text-ink'
            }`}
          >
            {f.label} {counts[f.value] ?? 0}
          </button>
        ))}
      </div>

      {threads.length === 0 ? (
        <div className="mt-4 rounded-[8px] border border-dashed border-line bg-white p-5 text-center">
          <p className="font-display text-lg font-medium">No threads yet</p>
          <p className="mt-1 text-sm leading-5 text-muted">
            {canEdit
              ? 'Highlight lines in the editor to pin the first comment to that range.'
              : 'Reviewers can pin comments to lines in the diff.'}
          </p>
        </div>
      ) : visible.length === 0 ? (
        <p className="mt-4 rounded-[8px] border border-dashed border-line bg-white p-4 text-center text-sm text-muted">
          No threads in this state.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {visible.map((thread) => {
            const meta = STATUS_META[thread.status] || STATUS_META.OPEN;
            const active = String(activeThreadId) === String(thread._id);
            const isBusy = Boolean(busy[thread._id]);
            const comments = thread.comments || [];
            return (
              <article
                key={thread._id}
                className={`rounded-[8px] border border-l-[3px] bg-white p-3 transition ${meta.card} ${
                  active ? 'border-cobalt ring-2 ring-cobalt/15' : 'border-line'
                }`}
              >
                {thread.outdated && (
                  <p
                    title={
                      thread.snippet
                        ? `Comment was anchored to:\n${thread.snippet}`
                        : 'The lines at this anchor changed since the comment was pinned.'
                    }
                    className="mb-2 inline-flex items-center gap-1.5 rounded-[5px] border border-amber/40 bg-amber/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber"
                  >
                    Outdated line — snippet changed
                  </p>
                )}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelect(thread)}
                    title="Scroll to and highlight these lines"
                    className={`rounded-[5px] border px-2 py-0.5 font-mono text-[11px] font-semibold transition ${
                      active
                        ? 'border-cobalt bg-cobalt text-white'
                        : 'border-cobalt/30 bg-cobalt/[0.06] text-cobalt hover:bg-cobalt/15'
                    }`}
                  >
                    {lineLabel(thread)}
                    <span className="ml-1.5 font-normal opacity-70">
                      {thread.pane === 'base' ? 'base' : 'proposed'}
                    </span>
                  </button>
                  <label className="sr-only" htmlFor={`status-${thread._id}`}>
                    Thread status
                  </label>
                  <select
                    id={`status-${thread._id}`}
                    value={thread.status}
                    disabled={!canEdit || isBusy}
                    onChange={(e) => changeStatus(thread._id, e.target.value)}
                    title={canEdit ? 'Change thread status' : 'Viewers cannot change thread status'}
                    className={`rounded-[5px] border px-2 py-1 font-mono text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-cobalt/20 disabled:cursor-not-allowed disabled:opacity-70 ${meta.select}`}
                  >
                    {STATUS_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {STATUS_META[s].label}
                      </option>
                    ))}
                  </select>
                </div>

                <ul className="mt-3 space-y-2.5">
                  {comments.map((comment, idx) => {
                    const authorName = comment.author?.name || 'Member';
                    return (
                      <li key={`${thread._id}-${idx}`} className="flex gap-2">
                        <Avatar name={authorName} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-[10px] text-muted">
                            {authorName}
                            {comment.createdAt ? ` · ${formatTime(comment.createdAt)}` : ''}
                          </p>
                          <p className="mt-0.5 whitespace-pre-wrap text-sm leading-5 text-ink">
                            {comment.text}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {errors[thread._id] && (
                  <p role="alert" className="mt-2 text-xs text-vermilion">
                    {errors[thread._id]}
                  </p>
                )}

                {canEdit ? (
                  <form onSubmit={(e) => submitReply(e, thread._id)} className="mt-3 border-t border-line pt-2.5">
                    <label htmlFor={`reply-${thread._id}`} className="sr-only">
                      Reply to thread at {lineLabel(thread)}
                    </label>
                    <textarea
                      id={`reply-${thread._id}`}
                      rows={2}
                      value={drafts[thread._id] || ''}
                      onChange={(e) => {
                        setDrafts((d) => ({ ...d, [thread._id]: e.target.value }));
                        onTyping?.(thread._id);
                      }}
                      placeholder="Reply to this thread…"
                      className="w-full resize-y rounded-[6px] border border-line bg-surface px-2.5 py-2 text-sm placeholder:text-muted/55 focus:border-cobalt focus:bg-white focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                    />
                    {(typingByThread[thread._id]?.length ?? 0) > 0 && (
                      <p className="mt-1.5 font-mono text-[10px] text-muted" aria-live="polite">
                        {typingByThread[thread._id].join(', ')}{' '}
                        {typingByThread[thread._id].length === 1 ? 'is' : 'are'} typing…
                      </p>
                    )}
                    <div className="mt-1.5 flex justify-end">
                      <button
                        type="submit"
                        disabled={isBusy || !(drafts[thread._id] || '').trim()}
                        className="rounded-[5px] bg-ink px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isBusy ? 'Sending…' : 'Reply'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-3 border-t border-line pt-2 font-mono text-[10px] text-muted">
                    Read-only: VIEWER role cannot reply
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
