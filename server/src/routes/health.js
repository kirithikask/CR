import { Router } from 'express';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    ok: true,
    uptime: Math.floor(process.uptime()),
  });
});

export default router;