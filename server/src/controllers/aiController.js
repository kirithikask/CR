import ReviewSession from '../models/ReviewSession.js';
import { computeDiffHunks, hashDiff } from '../services/diffService.js';
import { scanHeuristic } from '../services/heuristicScanner.js';
import { refreshTokenBudget } from '../utils/budget.js';
import { LANGUAGE_LABELS } from '../utils/languages.js';
import { emitToSession } from '../realtime.js';

const cache = new Map();
const CATEGORIES = ['N+1 Query', 'Auth/RBAC', 'Race Condition', 'Error Handling'];
const SEVERITIES = ['HIGH', 'MEDIUM', 'LOW'];
const HEURISTIC_TOKEN_COST = 100;

function heuristicSummary(count) {
  return count === 0
    ? 'Static fallback scan found no risks on the changed lines.'
    : `Static fallback scan flagged ${count} risk${count === 1 ? '' : 's'} on the changed lines.`;
}

function normalizeCategory(value) {
  const text = String(value || '').toLowerCase();
  if (/n\+1|query|performance|database|loop/.test(text)) return 'N+1 Query';
  if (/auth|rbac|security|permission|privilege|secret/.test(text)) return 'Auth/RBAC';
  if (/race|concurren|atomic|transaction|deadlock/.test(text)) return 'Race Condition';
  if (/error|exception|handling|catch/.test(text)) return 'Error Handling';
  return null;
}

function normalizeSeverity(value) {
  const sev = String(value || '').toUpperCase();
  if (SEVERITIES.includes(sev)) return sev;
  if (sev === 'CRITICAL' || sev === 'HIGH') return 'HIGH';
  if (sev === 'LOW' || sev === 'INFO') return 'LOW';
  return 'MEDIUM';
}

function parseJsonContent(content) {
  const cleaned = String(content || '')
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const candidate = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  return JSON.parse(candidate);
}

function sanitizeRisks(rawRisks, validLines) {
  if (!Array.isArray(rawRisks)) return [];
  const valid = new Set(validLines.map(Number));
  const out = [];
  const seen = new Set();
  for (const raw of rawRisks) {
    if (!raw || typeof raw !== 'object') continue;
    const startLine = Number(raw.startLine);
    const endLine = Number(raw.endLine ?? raw.startLine);
    if (!Number.isInteger(startLine) || !Number.isInteger(endLine)) continue;
    if (startLine < 1 || endLine < startLine) continue;
    if (!valid.has(startLine) || !valid.has(endLine)) continue;
    const category = normalizeCategory(raw.category);
    if (!category) continue;
    const key = `${startLine}:${endLine}:${category}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      startLine,
      endLine,
      category,
      severity: normalizeSeverity(raw.severity),
      title: String(raw.title || `${category} risk`).slice(0, 140),
      suggestion: String(raw.suggestion || 'Review this change carefully.').slice(0, 400),
    });
  }
  return out.sort((a, b) => a.startLine - b.startLine);
}

const LLM_PROVIDERS = {
  groq: {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b',
    keyEnvs: ['LLM_API_KEY', 'GROQ_API_KEY'],
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    keyEnvs: ['LLM_API_KEY', 'OPENAI_API_KEY'],
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openrouter/free',
    keyEnvs: ['LLM_API_KEY', 'OPENROUTER_API_KEY'],
  },
};

// Defaults to Groq (free tier, single API key); override with LLM_PROVIDER or explicit base URL/model.
function resolveLlmConfig() {
  const providerName = String(process.env.LLM_PROVIDER || 'groq').toLowerCase();
  const preset = LLM_PROVIDERS[providerName] || LLM_PROVIDERS.groq;
  const apiKey = preset.keyEnvs.map((name) => process.env[name]).find(Boolean) || '';
  return {
    provider: LLM_PROVIDERS[providerName] ? providerName : 'groq',
    apiKey,
    baseUrl: (process.env.LLM_BASE_URL || preset.baseUrl).replace(/\/+$/, ''),
    model: process.env.LLM_MODEL || preset.model,
  };
}

async function requestLlmReview(session) {
  const { apiKey, baseUrl, model } = resolveLlmConfig();
  if (!apiKey) throw new Error('LLM API key is not configured');
  const timeoutMs = Number(process.env.LLM_TIMEOUT_MS) || 15000;
  const modifiedLines = String(session.modifiedCode || '').slice(0, 20000);
  const numberedCode = modifiedLines
    .split('\n')
    .map((line, idx) => `${idx + 1}: ${line}`)
    .join('\n');

  const system = [
    'You are a senior code reviewer auditing a proposed diff.',
    'Return ONLY strict JSON with this shape:',
    '{"summary": string, "risks": [{"startLine": number, "endLine": number, "category": string, "severity": "HIGH"|"MEDIUM"|"LOW", "title": string, "suggestion": string}]}',
    `category must be exactly one of: ${CATEGORIES.map((c) => `"${c}"`).join(', ')}.`,
    'startLine and endLine are 1-based line numbers in the proposed (modified) file and must point at changed lines.',
    'Report only concrete risks present in the proposed code. Return at most 8 risks. Summary should be 1-2 sentences.',
  ].join(' ');

  const user = [
    `Language: ${LANGUAGE_LABELS[session.language] || session.language}`,
    `Session title: ${session.title}`,
    '',
    'Proposed file with line numbers:',
    numberedCode,
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`LLM request failed (${response.status}) ${text.slice(0, 120)}`);
    }
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error('LLM response was empty');
    const parsed = parseJsonContent(content);
    const tokens =
      Number(data?.usage?.total_tokens) ||
      Math.max(1, Math.ceil((content.length + user.length) / 4));
    return {
      summary: String(parsed.summary || 'LLM review completed.').slice(0, 600),
      risks: Array.isArray(parsed.risks) ? parsed.risks : [],
      source: 'llm',
      tokens: Math.max(1, Math.round(tokens)),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function aiReview(req, res, next) {
  try {
    const ws = req.workspace;
    const session = req.session;
    const budgetChanged = refreshTokenBudget(ws);

    const { hunks, validLines } = computeDiffHunks(session.baseCode, session.modifiedCode);
    if (hunks.length === 0 || validLines.length === 0) {
      if (budgetChanged) await ws.save();
      return res.json({
        summary: 'No changed lines to review.',
        risks: [],
        source: 'none',
        cacheHit: false,
        tokensConsumed: 0,
        tokensUsedToday: ws.tokensUsedToday,
        dailyTokenLimit: ws.dailyTokenLimit,
      });
    }

    const key = hashDiff(session.language, hunks);
    if (cache.has(key)) {
      if (budgetChanged) await ws.save();
      const cached = cache.get(key);
      const cachedRisks = sanitizeRisks(cached.risks, validLines);
      return res.json({
        ...cached,
        risks: cachedRisks,
        summary: cached.source === 'heuristic' ? heuristicSummary(cachedRisks.length) : cached.summary,
        cacheHit: true,
        tokensConsumed: 0,
        tokensUsedToday: ws.tokensUsedToday,
        dailyTokenLimit: ws.dailyTokenLimit,
      });
    }

    if (ws.tokensUsedToday >= ws.dailyTokenLimit) {
      if (budgetChanged) await ws.save();
      return res.status(429).json({
        message: 'Daily AI token budget reached for this workspace. Try again after the UTC day resets.',
        tokensUsedToday: ws.tokensUsedToday,
        dailyTokenLimit: ws.dailyTokenLimit,
      });
    }

    let result;
    try {
      const llm = await requestLlmReview(session);
      result = {
        summary: llm.summary,
        risks: sanitizeRisks(llm.risks, validLines),
        source: 'llm',
      };
      ws.tokensUsedToday += llm.tokens;
      result.tokensConsumed = llm.tokens;
    } catch {
      const heuristic = scanHeuristic(session.modifiedCode);
      const heuristicRisks = sanitizeRisks(heuristic.risks, validLines);
      result = {
        summary: heuristicSummary(heuristicRisks.length),
        risks: heuristicRisks,
        source: 'heuristic',
      };
      ws.tokensUsedToday += HEURISTIC_TOKEN_COST;
      result.tokensConsumed = HEURISTIC_TOKEN_COST;
    }

    ws.tokensResetAt = ws.tokensResetAt || new Date();
    await ws.save();
    cache.set(key, { summary: result.summary, risks: result.risks, source: result.source });
    if (cache.size > 500) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }

    res.json({
      ...result,
      cacheHit: false,
      tokensUsedToday: ws.tokensUsedToday,
      dailyTokenLimit: ws.dailyTokenLimit,
    });
  } catch (e) {
    next(e);
  }
}

function lineRange(thread) {
  return thread.startLine === thread.endLine
    ? `L${thread.startLine}`
    : `L${thread.startLine}–L${thread.endLine}`;
}

function commentText(comment) {
  const author = comment.author?.name ? `${comment.author.name}: ` : '';
  return `${author}${comment.text}`;
}

export function buildAdrMarkdown(session) {
  const language = LANGUAGE_LABELS[session.language] || session.language;
  const threads = session.threads || [];
  const resolved = threads.filter((t) => t.status === 'RESOLVED');
  const open = threads.filter((t) => t.status !== 'RESOLVED');

  const context = [
    `This decision record captures the architecture and code review of **${session.title}** (${language}). ${threads.length} review thread${threads.length === 1 ? '' : 's'} were opened, and ${resolved.length} ${resolved.length === 1 ? 'was' : 'were'} resolved.`,
  ];
  if (resolved.length === 0) {
    context.push(
      '',
      '_No threads have been resolved yet. Resolve review threads and regenerate this ADR to capture decisions._'
    );
  } else {
    context.push('', 'Resolved discussions:');
    for (const thread of resolved) {
      const discussion = (thread.comments || []).map(commentText).join(' / ');
      context.push(`- **${lineRange(thread)}** — ${discussion || 'Marked resolved without discussion.'}`);
    }
  }

  const decision = [];
  if (resolved.length === 0) {
    decision.push('- Pending: resolve one or more review threads to record a decision.');
  } else {
    for (const thread of resolved) {
      const comments = thread.comments || [];
      const latest = comments.length ? comments[comments.length - 1].text : '';
      decision.push(
        `- Accept the reviewed change at **${lineRange(thread)}**${
          latest ? `: ${latest}` : '.'
        }`
      );
    }
  }

  const consequences = [];
  if (resolved.length > 0) {
    consequences.push('- The agreed changes should be covered by automated tests before merging.');
  }
  if (open.length > 0) {
    consequences.push(
      `- ${open.length} thread${open.length === 1 ? '' : 's'} remain open or marked needs change and must be addressed before merge.`
    );
  }
  if (consequences.length === 0) {
    consequences.push('- No follow-up actions recorded.');
  }

  return [
    `# ADR: ${session.title}`,
    '',
    '## Context',
    ...context,
    '',
    '## Decision',
    ...decision,
    '',
    '## Consequences',
    ...consequences,
    '',
  ].join('\n');
}

export async function generateAdr(req, res, next) {
  try {
    const session = await ReviewSession.findById(req.params.sessionId).populate(
      'threads.comments.author',
      'name email'
    );
    if (!session) return res.status(404).json({ message: 'Session not found' });
    const adr = buildAdrMarkdown(session);
    session.adrDraft = adr;
    await session.save();
    emitToSession(session._id, 'session:adr', { sessionId: String(session._id), adr });
    emitToSession(session._id, 'session:updated', {
      sessionId: String(session._id),
      language: session.language,
      title: session.title,
      updatedAt: session.updatedAt,
    });
    res.json({ adr });
  } catch (e) {
    next(e);
  }
}
