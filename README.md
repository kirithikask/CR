# Draftline — Collaborative Code & Architecture Review Workspace

MERN + Socket.io + Monaco + AI diff audit. Multi-tenant code review rooms with RBAC, line-anchored threads, live presence, a cached/heuristic AI risk audit with a daily token budget, and ADR synthesis.

## Pages

- **`/login`** — Sign In / Create Account toggle, one-click **Demo login** (fills owner credentials), one-click **Login as Demo Reviewer** (opens the seeded workspace with a buggy webhook controller), live **API health badge** (`/api/health`).
- **`/dashboard`** — Workspace switcher + new workspace modal, role badge (OWNER / REVIEWER / VIEWER), daily AI token budget bar, Team & RBAC panel with owner-only invite form, review sessions list (language tag, open/resolved counts, ADR ready badge, last updated).
- **`/workspace/:workspaceId/session/:sessionId`** — Review room: header with Back to Dashboard, title, language dropdown, live presence avatars (`Online: N`), Save Snapshot (disabled for viewers), Run AI Diff Review, Generate ADR. 70% Monaco `<DiffEditor />` with floating "Comment on lines X–Y" toolbar. 30% inspector with three tabs:
  - **Threads** — status filters, line-anchored cards (click to scroll/highlight lines), colored Monaco gutter decorations per thread status, "Outdated line — snippet changed" drift badges after code edits, OPEN → NEEDS_CHANGE → RESOLVED status dropdown, real-time replies with typing indicators via Socket.io.
  - **AI audit** — explicit LLM Verified / Cache Hit / Static Fallback badge, tokens consumed, disabled up-front when there is no diff or the daily budget is spent, line-anchored risk cards (N+1 Query, Auth/RBAC, Race Condition, Error Handling; HIGH/MEDIUM/LOW), "Convert to Thread".
  - **Live snapshot notice** — teammates saving new code show a non-intrusive "Refresh diff" banner instead of overwriting unsaved edits.
  - **ADR** — Markdown preview (`# ADR`, `## Context`, `## Decision`, `## Consequences`) synthesized from resolved threads, Copy Markdown and Download .md.

## RBAC

| Role | Sessions & threads | Invite members | Run AI audit | Save snapshot / Generate ADR |
| --- | --- | --- | --- | --- |
| OWNER | yes | yes | yes | yes |
| REVIEWER | yes | no | yes | yes |
| VIEWER | read only | no | yes | no |

## Setup

```bash
# server
cd server
npm install
cp .env.example .env   # set MONGO_URI, CLIENT_URL, optional LLM_API_KEY
npm run seed           # seeds demo users, workspace, sessions, threads
npm run dev            # http://localhost:5000

# client
cd client
npm install
npm run dev            # http://localhost:5173 (proxies /api to :5000)
```

### Demo accounts (password `password123`)

- `demo@example.com` — OWNER
- `reviewer@example.com` — REVIEWER
- `viewer@example.com` — VIEWER

The seeded **Payments webhook handler** session is built for a quick demo: it contains an N+1 query, client-supplied tenant lookup (Auth/RBAC), read-modify-write race, and unhandled async failures for the AI audit to flag.

### Environment variables (server)

- `PORT` (default 5000), `MONGO_URI`, `CLIENT_URL` (`http://localhost:5173`), `JWT_SECRET`
- **AI review (optional, defaults to Groq):** create a free API key at https://console.groq.com/keys and set `LLM_API_KEY` in `server/.env`. Defaults: `LLM_PROVIDER=groq`, base URL `https://api.groq.com/openai/v1`, model `openai/gpt-oss-120b` (free tier: 10 req/min, 100 req/day, 200K tokens/day, no card required).
- Switching providers: set `LLM_PROVIDER` to `openai` (model `gpt-4o-mini`) or `openrouter` (model `openrouter/free`), or override `LLM_BASE_URL` / `LLM_MODEL` explicitly. Also accepts `GROQ_API_KEY` / `OPENAI_API_KEY` / `OPENROUTER_API_KEY`.
- When no key is configured or the provider call fails or times out (`LLM_TIMEOUT_MS`, default 15000), the AI audit falls back to the static heuristic scanner. Rate-limit (429) responses from the provider also trigger the fallback rather than failing the request.
- AI audits cache identical diffs and charge a per-workspace daily token budget (`dailyTokenLimit`, default 50,000); over-budget requests return 429.

## Tests

```bash
cd server && npm test
```
