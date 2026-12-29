import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import Avatar from '../components/Avatar.jsx';
import Modal from '../components/Modal.jsx';

const LANGUAGES = [
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'java', label: 'Java' },
];

const LANGUAGE_LABELS = Object.fromEntries(LANGUAGES.map((l) => [l.value, l.label]));

const ROLE_STYLES = {
  OWNER: 'border-cobalt/35 bg-cobalt/10 text-cobalt',
  REVIEWER: 'border-pine/35 bg-pine/10 text-pine',
  VIEWER: 'border-line bg-white text-muted',
};

function RoleBadge({ role }) {
  if (!role) return null;
  return (
    <span
      className={`inline-flex items-center rounded-[5px] border px-2 py-0.5 font-mono text-[11px] font-semibold ${
        ROLE_STYLES[role] || ROLE_STYLES.VIEWER
      }`}
    >
      {role}
    </span>
  );
}

function formatUpdated(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  if (diff < 60 * 1000) return 'just now';
  if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} min ago`;
  if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function TokenBudget({ used = 0, limit = 50000 }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = pct >= 90 ? 'bg-vermilion' : pct >= 75 ? 'bg-amber' : 'bg-cobalt';
  return (
    <div
      className="min-w-[190px]"
      title={`${used.toLocaleString()} of ${limit.toLocaleString()} daily AI tokens used (${pct}%)`}
    >
      <div className="flex items-baseline justify-between gap-3 font-mono text-[11px] leading-4">
        <span className="text-muted">Daily AI budget</span>
        <span className="text-ink">
          {used.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${tone}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1 font-mono text-[10px] text-muted">
        {used.toLocaleString()} / {limit.toLocaleString()} tokens used today
      </p>
    </div>
  );
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeId, setActiveId] = useState(
    () => localStorage.getItem('activeWorkspaceId') || ''
  );

  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState('');

  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [workspaceName, setWorkspaceName] = useState('');
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');

  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [sessionTitle, setSessionTitle] = useState('');
  const [sessionLanguage, setSessionLanguage] = useState('javascript');
  const [sessionBusy, setSessionBusy] = useState(false);
  const [sessionError, setSessionError] = useState('');

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('REVIEWER');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteNotice, setInviteNotice] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    api('/api/workspaces')
      .then((list) => {
        if (cancelled) return;
        const items = Array.isArray(list) ? list : [];
        setWorkspaces(items);
        setActiveId((prev) => {
          const next = items.some((w) => w.id === prev) ? prev : (items[0]?.id ?? '');
          if (next) localStorage.setItem('activeWorkspaceId', next);
          return next;
        });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401) logout();
        else setLoadError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [logout]);

  useEffect(() => {
    if (activeId) localStorage.setItem('activeWorkspaceId', activeId);
  }, [activeId]);

  useEffect(() => {
    if (!activeId) {
      setSessions([]);
      return undefined;
    }
    let cancelled = false;
    setSessionsLoading(true);
    setSessionsError('');
    api(`/api/${activeId}/sessions`)
      .then((data) => {
        if (!cancelled) setSessions(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401) logout();
        else setSessionsError(err.message);
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, logout]);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeId) || null,
    [workspaces, activeId]
  );
  const role = activeWorkspace?.myRole || null;
  const canCreateSession = role === 'OWNER' || role === 'REVIEWER';
  const isOwner = role === 'OWNER';

  function selectWorkspace(id) {
    setActiveId(id);
    setInviteEmail('');
    setInviteError('');
    setInviteNotice('');
  }

  async function createWorkspace(e) {
    e.preventDefault();
    const name = workspaceName.trim();
    if (!name) {
      setWorkspaceError('Give the workspace a name.');
      return;
    }
    setWorkspaceBusy(true);
    setWorkspaceError('');
    try {
      const created = await api('/api/workspaces', { method: 'POST', body: { name } });
      setWorkspaces((prev) => [created, ...prev]);
      selectWorkspace(created.id);
      setWorkspaceModalOpen(false);
      setWorkspaceName('');
    } catch (err) {
      setWorkspaceError(err.message);
    } finally {
      setWorkspaceBusy(false);
    }
  }

  async function inviteMember(e) {
    e.preventDefault();
    if (!inviteEmail.trim()) {
      setInviteError('Enter the email of a registered teammate.');
      return;
    }
    setInviteBusy(true);
    setInviteError('');
    setInviteNotice('');
    const email = inviteEmail.trim();
    try {
      const updated = await api(`/api/workspaces/${activeId}/invite`, {
        method: 'POST',
        body: { email, role: inviteRole },
      });
      setWorkspaces((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
      setInviteEmail('');
      setInviteNotice(`${email} now has ${inviteRole} access.`);
    } catch (err) {
      setInviteError(err.message);
    } finally {
      setInviteBusy(false);
    }
  }

  async function createSession(e) {
    e.preventDefault();
    const title = sessionTitle.trim();
    if (!title) {
      setSessionError('Give the review session a title.');
      return;
    }
    setSessionBusy(true);
    setSessionError('');
    try {
      const created = await api(`/api/${activeId}/sessions`, {
        method: 'POST',
        body: { title, language: sessionLanguage },
      });
      setSessionModalOpen(false);
      setSessionTitle('');
      setSessionLanguage('javascript');
      navigate(`/workspace/${activeId}/session/${created._id}`);
    } catch (err) {
      setSessionError(err.message);
    } finally {
      setSessionBusy(false);
    }
  }

  function signOut() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-6 lg:min-h-16">
          <div className="flex items-center gap-2.5">
            <span
              className="grid h-8 w-8 place-items-center rounded-[6px] border border-ink bg-ink font-mono text-[13px] font-semibold text-white"
              aria-hidden="true"
            >
              {'//'}
            </span>
            <span className="font-display text-lg font-semibold tracking-tight">Draftline</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="workspace-switcher" className="sr-only">
              Active workspace
            </label>
            <select
              id="workspace-switcher"
              value={activeId}
              onChange={(e) => selectWorkspace(e.target.value)}
              disabled={workspaces.length === 0}
              className="h-9 max-w-[220px] rounded-[6px] border border-line bg-white px-3 pr-8 text-sm font-medium text-ink focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20 disabled:opacity-60"
            >
              {workspaces.length === 0 && <option value="">No workspaces yet</option>}
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setWorkspaceError('');
                setWorkspaceModalOpen(true);
              }}
              className="h-9 rounded-[6px] border border-line bg-white px-3 text-sm font-medium text-ink transition hover:border-ink"
            >
              + New workspace
            </button>
            <RoleBadge role={role} />
          </div>

          <div className="ml-auto flex items-center gap-4">
            {activeWorkspace && (
              <TokenBudget
                used={activeWorkspace.tokensUsedToday}
                limit={activeWorkspace.dailyTokenLimit}
              />
            )}
            <div className="flex items-center gap-2.5">
              <Avatar name={user?.name || user?.email} size="md" />
              <div className="hidden leading-tight sm:block">
                <p className="text-sm font-medium">{user?.name || 'Account'}</p>
                <p className="max-w-[160px] truncate font-mono text-[10px] text-muted">
                  {user?.email}
                </p>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="h-9 rounded-[6px] border border-line bg-white px-3 text-sm font-medium text-muted transition hover:border-ink hover:text-ink"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:py-10">
        {loading ? (
          <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)]">
            <div className="panel h-72 animate-pulse rounded-[10px]" />
            <div className="panel h-72 animate-pulse rounded-[10px]" />
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="panel mx-auto max-w-lg rounded-[10px] border-vermilion/35 p-6 text-center"
          >
            <h2 className="font-display text-xl font-semibold">Could not load workspaces</h2>
            <p className="mt-2 text-sm text-muted">{loadError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-[6px] bg-cobalt px-4 py-2 text-sm font-semibold text-white hover:bg-cobalt-dark"
            >
              Try again
            </button>
          </div>
        ) : workspaces.length === 0 ? (
          <div className="panel hard-shadow mx-auto max-w-xl rounded-[10px] p-8 text-center">
            <div className="blueprint-grid mx-auto mb-5 grid h-16 w-16 place-items-center rounded-[10px] border border-line bg-white font-mono text-xl text-cobalt">
              {'{ }'}
            </div>
            <h1 className="font-display text-3xl font-semibold tracking-tight">
              Start your first workspace
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
              Workspaces hold your team, review sessions and daily AI token budget. Create one to
              invite teammates and open your first diff.
            </p>
            <button
              type="button"
              onClick={() => {
                setWorkspaceError('');
                setWorkspaceModalOpen(true);
              }}
              className="mt-6 rounded-[6px] bg-cobalt px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-cobalt-dark"
            >
              + New workspace
            </button>
          </div>
        ) : (
          <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)]">
            <aside className="panel h-fit rounded-[10px] p-5 lg:sticky lg:top-24">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-xl font-semibold tracking-tight">Team &amp; access</h2>
                <span className="font-mono text-[11px] text-muted">
                  {activeWorkspace.members.length} member
                  {activeWorkspace.members.length === 1 ? '' : 's'}
                </span>
              </div>

              <ul className="mt-4 space-y-3">
                {activeWorkspace.members.map((member) => (
                  <li key={`${member.user.id}-${member.role}`} className="flex items-center gap-3">
                    <Avatar name={member.user.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{member.user.name}</p>
                      <p className="truncate font-mono text-[10px] text-muted">
                        {member.user.email}
                      </p>
                    </div>
                    <RoleBadge role={member.role} />
                  </li>
                ))}
              </ul>

              <div className="mt-5 border-t border-line pt-4">
                {isOwner ? (
                  <form onSubmit={inviteMember} className="space-y-2.5">
                    <p className="text-sm font-medium">Invite a member</p>
                    <label htmlFor="invite-email" className="sr-only">
                      Member email
                    </label>
                    <input
                      id="invite-email"
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => {
                        setInviteEmail(e.target.value);
                        setInviteNotice('');
                      }}
                      placeholder="teammate@team.dev"
                      className="w-full rounded-[6px] border border-line bg-white px-3 py-2 text-sm placeholder:text-muted/55 focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                    />
                    <div className="flex gap-2">
                      <label htmlFor="invite-role" className="sr-only">
                        Member role
                      </label>
                      <select
                        id="invite-role"
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value)}
                        className="min-w-0 flex-1 rounded-[6px] border border-line bg-white px-2.5 py-2 text-sm focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20"
                      >
                        <option value="REVIEWER">REVIEWER</option>
                        <option value="VIEWER">VIEWER</option>
                        <option value="OWNER">OWNER</option>
                      </select>
                      <button
                        type="submit"
                        disabled={inviteBusy}
                        className="rounded-[6px] bg-ink px-3 py-2 text-sm font-medium text-white transition hover:bg-ink/85 disabled:opacity-60"
                      >
                        {inviteBusy ? 'Inviting…' : 'Invite'}
                      </button>
                    </div>
                    {inviteError && (
                      <p role="alert" className="text-sm text-vermilion">
                        {inviteError}
                      </p>
                    )}
                    {inviteNotice && <p className="text-sm text-pine">{inviteNotice}</p>}
                  </form>
                ) : (
                  <p className="text-sm leading-relaxed text-muted">
                    Only workspace owners can invite members or change roles.
                  </p>
                )}
              </div>

              <div className="mt-5 space-y-1 border-t border-line pt-4 font-mono text-[10px] leading-5 text-muted">
                <p>OWNER — manages access, edits and AI reviews</p>
                <p>REVIEWER — edits diffs, threads and ADRs</p>
                <p>VIEWER — reads sessions and runs AI audits</p>
              </div>
            </aside>

            <section aria-labelledby="sessions-heading">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1
                    id="sessions-heading"
                    className="font-display text-[2.15rem] font-semibold leading-tight tracking-tight"
                  >
                    Review sessions
                  </h1>
                  <p className="mt-1 text-sm text-muted">
                    Open a session to edit the diff, discuss lines and record decisions in{' '}
                    <span className="font-medium text-ink">{activeWorkspace.name}</span>.
                  </p>
                </div>
                <div className="text-right">
                  <button
                    type="button"
                    disabled={!canCreateSession}
                    title={
                      canCreateSession
                        ? 'Create a review session'
                        : 'Viewers cannot create review sessions'
                    }
                    onClick={() => {
                      setSessionError('');
                      setSessionTitle('');
                      setSessionLanguage('javascript');
                      setSessionModalOpen(true);
                    }}
                    className="rounded-[6px] bg-cobalt px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-cobalt-dark disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
                  >
                    + New review session
                  </button>
                  {!canCreateSession && (
                    <p className="mt-1.5 font-mono text-[10px] text-muted">
                      Your VIEWER role is read-only
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-6">
                {sessionsLoading ? (
                  <div className="panel space-y-0 divide-y divide-line rounded-[10px]">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="h-[86px] animate-pulse px-5 py-4">
                        <div className="h-4 w-1/3 rounded bg-line" />
                        <div className="mt-3 h-3 w-1/2 rounded bg-line/70" />
                      </div>
                    ))}
                  </div>
                ) : sessionsError ? (
                  <div
                    role="alert"
                    className="panel rounded-[10px] border-vermilion/35 p-5 text-sm text-vermilion"
                  >
                    {sessionsError}
                  </div>
                ) : sessions.length === 0 ? (
                  <div className="panel rounded-[10px] border-dashed p-10 text-center">
                    <h2 className="font-display text-2xl font-semibold tracking-tight">
                      No review sessions yet
                    </h2>
                    <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
                      {canCreateSession
                        ? 'Start a session with a title and language. You will get a side-by-side diff editor with line-anchored review threads.'
                        : 'Ask an owner or reviewer to start a session in this workspace.'}
                    </p>
                    {canCreateSession && (
                      <button
                        type="button"
                        onClick={() => {
                          setSessionError('');
                          setSessionModalOpen(true);
                        }}
                        className="mt-5 rounded-[6px] border border-ink bg-white px-4 py-2 text-sm font-semibold transition hover:bg-ink hover:text-white"
                      >
                        Start the first session
                      </button>
                    )}
                  </div>
                ) : (
                  <ul className="panel divide-y divide-line overflow-hidden rounded-[10px]">
                    {sessions.map((session) => {
                      const threads = session.threads || [];
                      const resolved = threads.filter((t) => t.status === 'RESOLVED').length;
                      const open = threads.length - resolved;
                      const adrReady = Boolean(session.adrDraft && session.adrDraft.trim());
                      return (
                        <li key={session._id}>
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/workspace/${activeId}/session/${session._id}`)
                            }
                            className="group block w-full px-5 py-4 text-left transition hover:bg-white"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-display text-[1.15rem] font-medium leading-snug tracking-tight group-hover:text-cobalt">
                                    {session.title}
                                  </h3>
                                  {adrReady && (
                                    <span className="inline-flex items-center rounded-[5px] border border-pine/35 bg-pine/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-pine">
                                      ADR ready
                                    </span>
                                  )}
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px]">
                                  <span className="rounded-[4px] border border-line bg-paper px-2 py-0.5 text-muted">
                                    {LANGUAGE_LABELS[session.language] || session.language}
                                  </span>
                                  <span className="text-amber">{open} open</span>
                                  <span className="text-muted/50">/</span>
                                  <span className="text-pine">{resolved} resolved</span>
                                </div>
                              </div>
                              <div className="text-right font-mono text-[11px] text-muted">
                                <p>Updated {formatUpdated(session.updatedAt)}</p>
                                <p className="mt-1 hidden text-[10px] group-hover:text-cobalt sm:block">
                                  Open review room
                                </p>
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </div>
        )}
      </main>

      {workspaceModalOpen && (
        <Modal
          title="New workspace"
          subtitle="A workspace has its own members, sessions and daily token budget."
          onClose={() => setWorkspaceModalOpen(false)}
        >
          <form onSubmit={createWorkspace} className="space-y-4">
            <div>
              <label htmlFor="workspace-name" className="mb-1.5 block text-sm font-medium">
                Workspace name
              </label>
              <input
                id="workspace-name"
                autoFocus
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                placeholder="Payments Platform Review"
                className="w-full rounded-[6px] border border-line bg-white px-3.5 py-2.5 text-[15px] placeholder:text-muted/55 focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20"
              />
            </div>
            {workspaceError && (
              <p role="alert" className="text-sm text-vermilion">
                {workspaceError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setWorkspaceModalOpen(false)}
                className="rounded-[6px] border border-line bg-white px-4 py-2 text-sm font-medium text-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={workspaceBusy}
                className="rounded-[6px] bg-cobalt px-4 py-2 text-sm font-semibold text-white hover:bg-cobalt-dark disabled:opacity-60"
              >
                {workspaceBusy ? 'Creating…' : 'Create workspace'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {sessionModalOpen && (
        <Modal
          title="New review session"
          subtitle="You can switch the language later inside the review room."
          onClose={() => setSessionModalOpen(false)}
        >
          <form onSubmit={createSession} className="space-y-4">
            <div>
              <label htmlFor="session-title" className="mb-1.5 block text-sm font-medium">
                Session title
              </label>
              <input
                id="session-title"
                autoFocus
                value={sessionTitle}
                onChange={(e) => setSessionTitle(e.target.value)}
                placeholder="Auth middleware refactor"
                className="w-full rounded-[6px] border border-line bg-white px-3.5 py-2.5 text-[15px] placeholder:text-muted/55 focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20"
              />
            </div>
            <div>
              <label htmlFor="session-language" className="mb-1.5 block text-sm font-medium">
                Language
              </label>
              <select
                id="session-language"
                value={sessionLanguage}
                onChange={(e) => setSessionLanguage(e.target.value)}
                className="w-full rounded-[6px] border border-line bg-white px-3 py-2.5 text-[15px] focus:border-cobalt focus:outline-none focus:ring-2 focus:ring-cobalt/20"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.value} value={lang.value}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
            {sessionError && (
              <p role="alert" className="text-sm text-vermilion">
                {sessionError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSessionModalOpen(false)}
                className="rounded-[6px] border border-line bg-white px-4 py-2 text-sm font-medium text-muted hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sessionBusy}
                className="rounded-[6px] bg-cobalt px-4 py-2 text-sm font-semibold text-white hover:bg-cobalt-dark disabled:opacity-60"
              >
                {sessionBusy ? 'Opening…' : 'Create session'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
