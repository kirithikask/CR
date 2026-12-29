import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { requireSessionRole } from '../middleware/rbac.js';
import * as c from '../controllers/aiController.js';

const r = Router();
r.use(protect);
r.post(
  '/:workspaceId/sessions/:sessionId/ai-review',
  requireSessionRole('OWNER', 'REVIEWER', 'VIEWER'),
  c.aiReview
);
r.post(
  '/:workspaceId/sessions/:sessionId/generate-adr',
  requireSessionRole('OWNER', 'REVIEWER'),
  c.generateAdr
);
export default r;
