import ReviewSession from '../models/ReviewSession.js';

export async function createSession(req, res, next) {
  try {
    const s = await ReviewSession.create({ workspaceId: req.params.workspaceId, title: req.body.title, language: req.body.language });
    res.status(201).json(s);
  } catch (e) { next(e); }
}
export async function listSessions(req, res, next) {
  try { res.json(await ReviewSession.find({ workspaceId: req.params.workspaceId })); } catch (e) { next(e); }
}
export async function getSession(req, res, next) {
  try { res.json(await ReviewSession.findById(req.params.sessionId)); } catch (e) { next(e); }
}
export async function updateSession(req, res, next) {
  try {
    const s = await ReviewSession.findById(req.params.sessionId);
    if (req.body.baseCode !== undefined) s.baseCode = req.body.baseCode;
    if (req.body.modifiedCode !== undefined) s.modifiedCode = req.body.modifiedCode;
    if (req.body.language !== undefined) s.language = req.body.language;
    await s.save();
    res.json(s);
  } catch (e) { next(e); }
}
export async function createThread(req, res, next) {
  try {
    const { startLine, endLine, pane } = req.body;
    if (startLine > endLine) return res.status(400).json({ message: 'Invalid line range' });
    const s = await ReviewSession.findById(req.params.sessionId);
    s.threads.push({ startLine, endLine, pane });
    await s.save();
    res.status(201).json(s.threads[s.threads.length - 1]);
  } catch (e) { next(e); }
}
export async function replyThread(req, res, next) {
  try {
    const s = await ReviewSession.findById(req.params.sessionId);
    const t = s.threads.id(req.params.threadId);
    t.comments.push({ author: req.user.id, text: req.body.text });
    await s.save();
    res.json(t);
  } catch (e) { next(e); }
}
export async function updateThreadStatus(req, res, next) {
  try {
    const s = await ReviewSession.findById(req.params.sessionId);
    const t = s.threads.id(req.params.threadId);
    t.status = req.body.status;
    await s.save();
    res.json(t);
  } catch (e) { next(e); }
}
