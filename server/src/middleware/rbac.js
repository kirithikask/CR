import mongoose from 'mongoose';
import Workspace from '../models/Workspace.js';
import ReviewSession from '../models/ReviewSession.js';
import { resolveRole } from '../utils/roles.js';

function forbidden(res) {
  return res.status(403).json({ message: 'Forbidden' });
}

export function requireWorkspaceRole(...roles) {
  return async (req, res, next) => {
    try {
      const workspaceId = req.params.workspaceId || req.body.workspaceId;
      if (!workspaceId || !mongoose.isValidObjectId(workspaceId)) {
        return res.status(404).json({ message: 'Workspace not found' });
      }
      const ws = await Workspace.findById(workspaceId);
      if (!ws) return res.status(404).json({ message: 'Workspace not found' });
      const role = resolveRole(ws, req.user.id);
      if (!role || !roles.includes(role)) return forbidden(res);
      req.workspace = ws;
      req.userRole = role;
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function requireSessionRole(...roles) {
  return async (req, res, next) => {
    try {
      const sessionId = req.params.sessionId || req.body.sessionId;
      if (!sessionId || !mongoose.isValidObjectId(sessionId)) {
        return res.status(404).json({ message: 'Session not found' });
      }
      const session = await ReviewSession.findById(sessionId);
      if (!session) return res.status(404).json({ message: 'Session not found' });
      const ws = await Workspace.findById(session.workspaceId);
      if (!ws) return res.status(404).json({ message: 'Workspace not found' });
      if (req.params.workspaceId && String(req.params.workspaceId) !== String(ws._id)) {
        return res.status(404).json({ message: 'Session not found in workspace' });
      }
      const role = resolveRole(ws, req.user.id);
      if (!role || !roles.includes(role)) return forbidden(res);
      req.session = session;
      req.workspace = ws;
      req.userRole = role;
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function requireThreadRole(...roles) {
  return async (req, res, next) => {
    try {
      const threadId = req.params.threadId;
      if (!threadId || !mongoose.isValidObjectId(threadId)) {
        return res.status(404).json({ message: 'Thread not found' });
      }
      const session = await ReviewSession.findOne({ 'threads._id': threadId });
      if (!session) return res.status(404).json({ message: 'Thread not found' });
      const ws = await Workspace.findById(session.workspaceId);
      if (!ws) return res.status(404).json({ message: 'Workspace not found' });
      const role = resolveRole(ws, req.user.id);
      if (!role || !roles.includes(role)) return forbidden(res);
      req.session = session;
      req.workspace = ws;
      req.userRole = role;
      next();
    } catch (e) {
      next(e);
    }
  };
}
