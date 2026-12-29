import Workspace from '../models/Workspace.js';

export function requireWorkspaceRole(...roles) {
  return async (req, res, next) => {
    const ws = await Workspace.findById(req.params.workspaceId || req.body.workspaceId);
    if (!ws) return res.status(404).json({ message: 'Workspace not found' });
    const member = ws.members.find((m) => String(m.user) === String(req.user.id));
    const isOwner = String(ws.owner) === String(req.user.id);
    const role = isOwner ? 'OWNER' : member?.role;
    if (!role || !roles.includes(role)) return res.status(403).json({ message: 'Forbidden' });
    req.workspace = ws;
    req.userRole = role;
    next();
  };
}
