import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import * as c from '../controllers/sessionController.js';

const r = Router();
r.use(protect);
r.post('/:workspaceId/sessions', requireWorkspaceRole('OWNER', 'REVIEWER'), c.createSession);
r.get('/:workspaceId/sessions', requireWorkspaceRole('OWNER', 'REVIEWER', 'VIEWER'), c.listSessions);
r.get('/sessions/:sessionId', c.getSession);
r.patch('/sessions/:sessionId', requireWorkspaceRole('OWNER', 'REVIEWER'), c.updateSession);
r.post('/sessions/:sessionId/threads', requireWorkspaceRole('OWNER', 'REVIEWER'), c.createThread);
r.post('/threads/:threadId/comments', c.replyThread);
r.patch('/threads/:threadId/status', c.updateThreadStatus);
export default r;
