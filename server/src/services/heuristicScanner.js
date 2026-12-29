const CATEGORY = {
  nPlusOne: 'N+1 Query',
  auth: 'Auth/RBAC',
  race: 'Race Condition',
  errors: 'Error Handling',
};

const DB_QUERY_RE =
  /\.(?:find|findOne|findById|findUnique|findFirst|query|aggregate|findAll)\s*\(/;
const LOOP_RE = /\b(?:for|while)\s*\(|\.(?:forEach|map|filter|reduce)\s*\(/;
const SAVE_RE = /\.save\s*\(|\bcreate\s*\(/;

function countBraces(line, state) {
  // Returns braces encountered outside strings/comments and updates quote state.
  let opens = 0;
  let closes = 0;
  let { quote } = state;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') break;
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') opens++;
    if (ch === '}') closes++;
  }
  state.quote = quote;
  return { opens, closes };
}

function nextLines(lines, index, count) {
  return lines.slice(index + 1, index + 1 + count).join('\n');
}

export function scanHeuristic(code) {
  const findings = [];
  const seen = new Set();
  const lines = String(code || '').split('\n');

  function add(startLine, endLine, category, severity, title, suggestion) {
    const key = `${startLine}:${category}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({
      startLine,
      endLine: Math.max(startLine, endLine),
      category,
      severity,
      title,
      suggestion,
    });
  }

  // Scope stack tracks try/loop blocks so we can reason about guards and loops.
  const scopeStack = [];
  const quoteState = { quote: null };
  let pendingTry = false;
  let pendingLoop = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const lineNumber = i + 1;
    if (!trimmed) continue;

    const insideTry = scopeStack.includes('try') || /\btry\b/.test(trimmed);
    const insideLoop = scopeStack.includes('loop');

    // Error Handling: awaited calls outside a try/catch guard.
    if (/\bawait\b/.test(trimmed) && !insideTry && !/\.catch\s*\(/.test(trimmed)) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.errors,
        'MEDIUM',
        'Unhandled async failure',
        'Wrap this await in try/catch or route failures to an error handler.'
      );
    }

    // N+1 Query: database lookup inside a loop (or loop + lookup on one line).
    const hasLoop = LOOP_RE.test(trimmed);
    if (DB_QUERY_RE.test(trimmed) && (insideLoop || (hasLoop && DB_QUERY_RE.test(trimmed)))) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.nPlusOne,
        'HIGH',
        'Query inside a loop (N+1)',
        'Batch or preload the related records before the loop.'
      );
    }

    // Auth/RBAC: hardcoded secret fallbacks, client-supplied ids, client-controlled roles.
    if (/jwt\.(?:sign|verify)\s*\([^)]*\|\|\s*['"]/.test(line)) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.auth,
        'HIGH',
        'Hardcoded JWT secret fallback',
        'Require JWT_SECRET from the environment and fail fast when it is missing.'
      );
    }
    if (/findById\s*\(\s*req\.(?:params|body)\./.test(line)) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.auth,
        'HIGH',
        'Resource loaded by client-supplied id',
        'Verify workspace membership or ownership before reading or mutating this record.'
      );
    }
    if (
      DB_QUERY_RE.test(line) &&
      /req\.(?:params|body|query)\.[A-Za-z_$][\w$]*/.test(line)
    ) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.auth,
        'HIGH',
        'Query scoped by client-supplied input',
        'Derive the filter from the authenticated user or check workspace access before querying.'
      );
    }
    if (/req\.body\.(?:role|roles|isAdmin|isOwner|permissions)\b/.test(line)) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.auth,
        'HIGH',
        'Client-controlled role or privilege',
        'Derive roles and permissions on the server from trusted membership records.'
      );
    }
    if (/password\s*===\s*req\.body\.password/.test(line)) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.auth,
        'HIGH',
        'Plaintext password comparison',
        'Hash passwords with bcrypt/argon2 and compare using the hash.'
      );
    }

    // Race Condition: check-then-insert and read-modify-write followed by save.
    if (/\bif\s*\(\s*existing\s*\)/.test(trimmed) && /\bcreate\s*\(/.test(nextLines(lines, i, 8))) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.race,
        'MEDIUM',
        'Check-then-insert race',
        'Enforce a unique index and handle duplicate-key errors instead of relying on a prior read.'
      );
    }
    if (/(?:\+=|-=)/.test(trimmed) && /\.save\s*\(/.test(nextLines(lines, i, 10))) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.race,
        'MEDIUM',
        'Read-modify-write can lose concurrent updates',
        'Use an atomic $inc/$push update or a transaction instead of mutate-then-save.'
      );
    }
    if (/\.length\s*\+\s*1\b/.test(trimmed) && /\.save\s*\(|\bcreate\s*\(/.test(nextLines(lines, i, 8))) {
      add(
        lineNumber,
        lineNumber,
        CATEGORY.race,
        'LOW',
        'Derived value computed before write',
        'Prefer database-generated ids/counters to avoid collisions under concurrency.'
      );
    }

    // Update scope tracking for following lines.
    if (/\btry\b/.test(trimmed) && !/\bcatch\b/.test(trimmed)) pendingTry = true;
    if (hasLoop) pendingLoop = true;
    const { opens, closes } = countBraces(line, quoteState);
    for (let k = 0; k < opens; k++) {
      scopeStack.push(pendingTry ? 'try' : pendingLoop ? 'loop' : 'block');
      pendingTry = false;
      pendingLoop = false;
    }
    for (let k = 0; k < closes; k++) {
      scopeStack.pop();
    }
    if (pendingTry && !/\btry\b/.test(trimmed)) pendingTry = false;
    if (pendingLoop && !hasLoop) pendingLoop = false;
    if (pendingLoop && opens > 0) pendingLoop = false;
  }

  return {
    summary:
      findings.length === 0
        ? 'Static fallback scan found no risks on the changed code.'
        : `Static fallback scan flagged ${findings.length} risk${
            findings.length === 1 ? '' : 's'
          } on the changed lines.`,
    risks: findings,
  };
}
