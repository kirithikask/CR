import { diffLines } from 'diff';
import crypto from 'crypto';

export function computeDiffHunks(baseCode, modifiedCode) {
  const changes = diffLines(baseCode, modifiedCode);
  const hunks = [];
  const validLines = new Set();
  let line = 1;
  for (const c of changes) {
    if (c.added) {
      for (let i = 0; i < c.count; i++) validLines.add(line + i);
      hunks.push({ type: 'added', value: c.value, startLine: line, count: c.count });
      line += c.count;
    } else if (c.removed) {
      hunks.push({ type: 'removed', value: c.value, startLine: line, count: c.count });
    } else {
      line += c.count;
    }
  }
  return { hunks, validLines: [...validLines] };
}

export function hashDiff(language, hunks) {
  return crypto.createHash('sha256').update(language + JSON.stringify(hunks)).digest('hex');
}
