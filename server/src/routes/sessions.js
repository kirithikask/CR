import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import {
  requireWorkspaceRole,
  requireSessionRole,
  requireThreadRole,
} from '../middleware/rbac.js';
import * as c from '../controllers/sessionController.js';

const r = Router();
r.use(protect);
r.post('/:workspaceId/sessions', requireWorkspaceRole('OWNER', 'REVIEWER'), c.createSession);
r.get(
  '/:workspaceId/sessions',
  requireWorkspaceRole('OWNER', 'REVIEWER', 'VIEWER'),
  c.listSessions
);
r.get(
  '/sessions/:sessionId',
  requireSessionRole('OWNER', 'REVIEWER', 'VIEWER'),
  c.getSession
);
r.patch('/sessions/:sessionId', requireSessionRole('OWNER', 'REVIEWER'), c.updateSession);
r.post('/sessions/:sessionId/threads', requireSessionRole('OWNER', 'REVIEWER'), c.createThread);
r.post('/threads/:threadId/comments', requireThreadRole('OWNER', 'REVIEWER'), c.replyThread);
r.patch('/threads/:threadId/status', requireThreadRole('OWNER', 'REVIEWER'), c.updateThreadStatus);
export default r;
