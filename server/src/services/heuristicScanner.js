export function scanHeuristic(code) {
  const findings = [];
  const lines = code.split('\n');
  lines.forEach((l, i) => {
    if (/console\.log/.test(l)) findings.push({ startLine: i + 1, endLine: i + 1, category: 'logging', severity: 'low', title: 'console.log leak', suggestion: 'Remove debug log' });
    if (/\.find\(/.test(l) && /for\s*\(/.test(l)) findings.push({ startLine: i + 1, endLine: i + 1, category: 'performance', severity: 'medium', title: 'find inside loop (N+1)', suggestion: 'Hoist lookup' });
    if (/await/.test(l) && !/try/.test(l)) findings.push({ startLine: i + 1, endLine: i + 1, category: 'error-handling', severity: 'medium', title: 'Unawaited/unguarded async', suggestion: 'Wrap in try/catch' });
  });
  return { summary: 'Heuristic fallback scan', risks: findings };
}
