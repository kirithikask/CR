import ReviewSession from '../models/ReviewSession.js';
import { normalizeLanguage } from '../utils/languages.js';
import { emitToSession } from '../realtime.js';

const THREAD_STATUSES = ['OPEN', 'NEEDS_CHANGE', 'RESOLVED'];
const PANES = ['base', 'modified'];

async function populateThreads(session) {
  await session.populate('threads.comments.author', 'name email');
  return session;
}

function findThread(session, threadId) {
  const thread = session.threads.id(threadId);
  if (!thread) return null;
  const found = session.threads.find((t) => String(t._id) === String(threadId));
  return found || thread;
}

function parseLine(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : null;
}

// Stores the first two lines of a thread's anchored range so we can detect line drift later.
export function threadSnippet(code, startLine, endLine) {
  const lines = String(code || '').split('\n');
  const lastLine = Math.min(endLine || startLine, startLine + 1);
  return lines.slice(startLine - 1, lastLine).join('\n').trim();
}

// Re-check every anchored thread against the saved code and mark drifted threads outdated.
function markOutdatedThreads(session) {
  const changed = [];
  for (const thread of session.threads) {
    if (!thread.snippet) continue;
    const code = thread.pane === 'base' ? session.baseCode : session.modifiedCode;
    const current = threadSnippet(code, thread.startLine, thread.endLine);
    const outdated = current !== thread.snippet;
    if (thread.outdated !== outdated) {
      thread.outdated = outdated;
      changed.push(thread);
    }
  }
  return changed;
}

export async function createSession(req, res, next) {
  try {
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ message: 'Session title is required' });
    if (title.length > 140) return res.status(400).json({ message: 'Session title is too long' });
    const language = normalizeLanguage(req.body?.language);
    if (!language) return res.status(400).json({ message: 'Unsupported language' });
    const baseCode = typeof req.body?.baseCode === 'string' ? req.body.baseCode : '';
    const modifiedCode = typeof req.body?.modifiedCode === 'string' ? req.body.modifiedCode : '';
    const s = await ReviewSession.create({
      workspaceId: req.params.workspaceId,
      title,
      language,
      baseCode,
      modifiedCode,
    });
    res.status(201).json(s);
  } catch (e) {
    next(e);
  }
}

export async function listSessions(req, res, next) {
  try {
    const sessions = await ReviewSession.find({ workspaceId: req.params.workspaceId }).sort({
      updatedAt: -1,
    });
    res.json(sessions);
  } catch (e) {
    next(e);
  }
}

export async function getSession(req, res, next) {
  try {
    const s = await ReviewSession.findById(req.params.sessionId).populate(
      'threads.comments.author',
      'name email'
    );
    if (!s) return res.status(404).json({ message: 'Session not found' });
    res.json(s);
  } catch (e) {
    next(e);
  }
}

export async function updateSession(req, res, next) {
  try {
    const s = req.session;
    let changed = false;
    let codeChanged = false;
    if (req.body?.baseCode !== undefined) {
      if (typeof req.body.baseCode !== 'string') {
        return res.status(400).json({ message: 'baseCode must be a string' });
      }
      if (s.baseCode !== req.body.baseCode) codeChanged = true;
      s.baseCode = req.body.baseCode;
      changed = true;
    }
    if (req.body?.modifiedCode !== undefined) {
      if (typeof req.body.modifiedCode !== 'string') {
        return res.status(400).json({ message: 'modifiedCode must be a string' });
      }
      if (s.modifiedCode !== req.body.modifiedCode) codeChanged = true;
      s.modifiedCode = req.body.modifiedCode;
      changed = true;
    }
    if (req.body?.language !== undefined) {
      const language = normalizeLanguage(req.body.language);
      if (!language) return res.status(400).json({ message: 'Unsupported language' });
      s.language = language;
      changed = true;
    }
    if (req.body?.title !== undefined) {
      const title = String(req.body.title).trim();
      if (!title) return res.status(400).json({ message: 'Session title is required' });
      s.title = title;
      changed = true;
    }
    if (!changed) return res.status(400).json({ message: 'No fields to update' });
    const outdatedChanged = codeChanged ? markOutdatedThreads(s) : [];
    await s.save();
    await populateThreads(s);
    const updatedIds = new Set(outdatedChanged.map((t) => String(t._id)));
    for (const thread of s.threads) {
      if (updatedIds.has(String(thread._id))) {
        emitToSession(s._id, 'thread:updated', { sessionId: String(s._id), thread });
      }
    }
    emitToSession(s._id, 'session:updated', {
      sessionId: String(s._id),
      language: s.language,
      title: s.title,
      updatedAt: s.updatedAt,
    });
    if (codeChanged) {
      emitToSession(s._id, 'session:snapshot', {
        sessionId: String(s._id),
        actorId: String(req.user.id),
        actorEmail: req.user.email || '',
        updatedAt: s.updatedAt,
      });
    }
    res.json(s);
  } catch (e) {
    next(e);
  }
}

export async function createThread(req, res, next) {
  try {
    const s = req.session;
    const startLine = parseLine(req.body?.startLine);
    const endLine = parseLine(req.body?.endLine ?? req.body?.startLine);
    const pane = PANES.includes(req.body?.pane) ? req.body.pane : 'modified';
    const text = String(req.body?.text || '').trim();
    if (!startLine || !endLine) {
      return res.status(400).json({ message: 'startLine and endLine must be positive integers' });
    }
    if (startLine > endLine) return res.status(400).json({ message: 'Invalid line range' });
    if (!text) return res.status(400).json({ message: 'Comment text is required' });
    const paneCode = pane === 'base' ? s.baseCode : s.modifiedCode;
    s.threads.push({
      startLine,
      endLine,
      pane,
      snippet: threadSnippet(paneCode, startLine, endLine),
      outdated: false,
      status: 'OPEN',
      comments: [{ author: req.user.id, text }],
    });
    await s.save();
    await populateThreads(s);
    const thread = s.threads[s.threads.length - 1];
    emitToSession(s._id, 'thread:created', { sessionId: String(s._id), thread });
    res.status(201).json(thread);
  } catch (e) {
    next(e);
  }
}

export async function replyThread(req, res, next) {
  try {
    const s = req.session;
    const thread = findThread(s, req.params.threadId);
    if (!thread) return res.status(404).json({ message: 'Thread not found' });
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ message: 'Reply text is required' });
    thread.comments.push({ author: req.user.id, text });
    await s.save();
    await populateThreads(s);
    const updated = s.threads.find((t) => String(t._id) === String(req.params.threadId));
    emitToSession(s._id, 'thread:replied', { sessionId: String(s._id), thread: updated });
    res.json(updated);
  } catch (e) {
    next(e);
  }
}

export async function updateThreadStatus(req, res, next) {
  try {
    const s = req.session;
    const thread = findThread(s, req.params.threadId);
    if (!thread) return res.status(404).json({ message: 'Thread not found' });
    const status = String(req.body?.status || '').toUpperCase();
    if (!THREAD_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Status must be OPEN, NEEDS_CHANGE or RESOLVED' });
    }
    thread.status = status;
    await s.save();
    await populateThreads(s);
    const updated = s.threads.find((t) => String(t._id) === String(req.params.threadId));
    emitToSession(s._id, 'thread:updated', { sessionId: String(s._id), thread: updated });
    res.json(updated);
  } catch (e) {
    next(e);
  }
}
