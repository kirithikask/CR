import Workspace from '../models/Workspace.js';
import User from '../models/User.js';

export async function createWorkspace(req, res, next) {
  try {
    const ws = await Workspace.create({ name: req.body.name, owner: req.user.id, members: [{ user: req.user.id, role: 'OWNER' }] });
    res.status(201).json(ws);
  } catch (e) { next(e); }
}
export async function listWorkspaces(req, res, next) {
  try {
    const ws = await Workspace.find({ 'members.user': req.user.id });
    res.json(ws);
  } catch (e) { next(e); }
}
export async function inviteMember(req, res, next) {
  try {
    const { email, role } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ message: 'User not found' });
    const ws = await Workspace.findById(req.params.workspaceId);
    ws.members.push({ user: user._id, role: role || 'VIEWER' });
    await ws.save();
    res.json(ws);
  } catch (e) { next(e); }
}
