import ReviewSession from '../models/ReviewSession.js';
import Workspace from '../models/Workspace.js';
import { computeDiffHunks, hashDiff } from '../services/diffService.js';
import { scanHeuristic } from '../services/heuristicScanner.js';

const cache = new Map();

export async function aiReview(req, res, next) {
  try {
    const ws = await Workspace.findById(req.params.workspaceId);
    if (ws.tokensUsedToday >= ws.dailyTokenLimit) return res.status(429).json({ message: 'Token limit exceeded' });
    const session = await ReviewSession.findById(req.params.sessionId);
    const { hunks, validLines } = computeDiffHunks(session.baseCode, session.modifiedCode);
    const key = hashDiff(session.language, hunks);
    if (cache.has(key)) return res.json({ ...cache.get(key), cacheHit: true, tokensUsedToday: ws.tokensUsedToday, dailyTokenLimit: ws.dailyTokenLimit });
    let result;
    try {
      const apiKey = process.env.LLM_API_KEY;
      if (!apiKey) throw new Error('no key');
      result = { summary: 'LLM review placeholder', risks: [] };
    } catch {
      result = scanHeuristic(session.modifiedCode);
    }
    result.risks = result.risks.filter((r) => validLines.includes(r.startLine) && validLines.includes(r.endLine));
    ws.tokensUsedToday += 100;
    await ws.save();
    cache.set(key, result);
    res.json({ ...result, cacheHit: false, tokensUsedToday: ws.tokensUsedToday, dailyTokenLimit: ws.dailyTokenLimit });
  } catch (e) { next(e); }
}
export async function generateAdr(req, res, next) {
  try {
    const session = await ReviewSession.findById(req.params.sessionId);
    const resolved = session.threads.filter((t) => t.status === 'RESOLVED');
    const md = `# ADR: ${session.title}\n\n## Context\n${resolved.map((t) => t.comments.map((c) => c.text).join(' ')).join('\n')}\n\n## Decision\nPending\n\n## Consequences\nTBD`;
    session.adrDraft = md;
    await session.save();
    res.json({ adr: md });
  } catch (e) { next(e); }
}
