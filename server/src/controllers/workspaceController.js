import Workspace from '../models/Workspace.js';
import User from '../models/User.js';
import { ROLES } from '../utils/roles.js';
import { refreshTokenBudget, serializeWorkspace } from '../utils/budget.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function populateWorkspace(ws) {
  return ws.populate('members.user', 'name email');
}

export async function createWorkspace(req, res, next) {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ message: 'Workspace name is required' });
    if (name.length > 80) return res.status(400).json({ message: 'Workspace name is too long' });
    const ws = await Workspace.create({
      name,
      owner: req.user.id,
      members: [{ user: req.user.id, role: 'OWNER' }],
      tokensUsedToday: 0,
      tokensResetAt: new Date(),
    });
    await populateWorkspace(ws);
    res.status(201).json(serializeWorkspace(ws, req.user.id));
  } catch (e) {
    next(e);
  }
}

export async function listWorkspaces(req, res, next) {
  try {
    const list = await Workspace.find({ 'members.user': req.user.id })
      .populate('members.user', 'name email')
      .sort({ updatedAt: -1 });
    const out = [];
    for (const ws of list) {
      if (refreshTokenBudget(ws)) await ws.save();
      out.push(serializeWorkspace(ws, req.user.id));
    }
    res.json(out);
  } catch (e) {
    next(e);
  }
}

export async function getWorkspace(req, res, next) {
  try {
    const ws = req.workspace;
    if (refreshTokenBudget(ws)) await ws.save();
    await populateWorkspace(ws);
    res.json(serializeWorkspace(ws, req.user.id));
  } catch (e) {
    next(e);
  }
}

export async function inviteMember(req, res, next) {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = String(req.body?.role || 'VIEWER').toUpperCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ message: 'Enter a valid email address' });
    if (!ROLES.includes(role)) return res.status(400).json({ message: 'Role must be OWNER, REVIEWER or VIEWER' });
    const ws = req.workspace;
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: 'No account found for that email. Ask them to register first.' });
    }
    if (String(ws.owner) === String(user._id)) {
      return res.status(400).json({ message: 'Workspace owner already has full access' });
    }
    const existing = ws.members.find((m) => String(m.user) === String(user._id));
    if (existing) {
      existing.role = role;
    } else {
      ws.members.push({ user: user._id, role });
    }
    await ws.save();
    await populateWorkspace(ws);
    res.json(serializeWorkspace(ws, req.user.id));
  } catch (e) {
    next(e);
  }
}
