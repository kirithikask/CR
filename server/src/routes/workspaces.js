import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { requireWorkspaceRole } from '../middleware/rbac.js';
import * as c from '../controllers/workspaceController.js';

const r = Router();
r.use(protect);
r.post('/', c.createWorkspace);
r.get('/', c.listWorkspaces);
r.get('/:workspaceId', requireWorkspaceRole('OWNER', 'REVIEWER', 'VIEWER'), c.getWorkspace);
r.post('/:workspaceId/invite', requireWorkspaceRole('OWNER'), c.inviteMember);
export default r;
