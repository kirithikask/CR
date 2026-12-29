import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveRole } from '../src/utils/roles.js';
import { refreshTokenBudget } from '../src/utils/budget.js';
import { scanHeuristic } from '../src/services/heuristicScanner.js';
import { buildAdrMarkdown } from '../src/controllers/aiController.js';

test('resolveRole resolves owner, member roles, and non-members', () => {
  const workspace = {
    owner: 'u1',
    members: [
      { user: 'u1', role: 'OWNER' },
      { user: 'u2', role: 'REVIEWER' },
      { user: { _id: 'u3' }, role: 'VIEWER' },
    ],
  };
  assert.equal(resolveRole(workspace, 'u1'), 'OWNER');
  assert.equal(resolveRole(workspace, 'u2'), 'REVIEWER');
  assert.equal(resolveRole(workspace, 'u3'), 'VIEWER');
  assert.equal(resolveRole(workspace, 'u4'), null);
  assert.equal(resolveRole(null, 'u1'), null);
});

test('refreshTokenBudget resets once per UTC day', () => {
  const ws = { tokensUsedToday: 1200, tokensResetAt: new Date() };
  assert.equal(refreshTokenBudget(ws), false);
  ws.tokensResetAt = new Date(Date.UTC(2020, 0, 1));
  assert.equal(refreshTokenBudget(ws), true);
  assert.equal(ws.tokensUsedToday, 0);
});

test('heuristic scanner flags N+1 query inside loop', () => {
  const code = `async function run(ids) {
  for (const id of ids) {
    const row = await User.findById(id);
    rows.push(row);
  }
}`;
  const result = scanHeuristic(code);
  const nPlusOne = result.risks.find((r) => r.category === 'N+1 Query');
  assert.ok(nPlusOne, 'expected an N+1 Query finding');
  assert.equal(nPlusOne.severity, 'HIGH');
  assert.equal(nPlusOne.startLine, 3);
});

test('heuristic scanner flags client-controlled role', () => {
  const code = `export async function invite(req, res) {
  const role = req.body.role || 'VIEWER';
  res.json({ role });
}`;
  const result = scanHeuristic(code);
  assert.ok(result.risks.some((r) => r.category === 'Auth/RBAC' && r.startLine === 2));
});

test('heuristic scanner flags query scoped by client-supplied input', () => {
  const code = `export async function getOrders(req, res) {
  const orders = await Order.find({ userId: req.params.userId });
  res.json(orders);
}`;
  const result = scanHeuristic(code);
  assert.ok(
    result.risks.some(
      (r) => r.category === 'Auth/RBAC' && r.startLine === 2 && /client-supplied/i.test(r.title)
    )
  );
});

test('buildAdrMarkdown synthesizes resolved threads only', () => {
  const session = {
    title: 'Order summary aggregation',
    language: 'javascript',
    threads: [
      {
        startLine: 5,
        endLine: 10,
        status: 'RESOLVED',
        comments: [
          { author: { name: 'Riya' }, text: 'N+1 in loop.' },
          { author: { name: 'Demo' }, text: 'Batch with $in.' },
        ],
      },
      {
        startLine: 12,
        endLine: 12,
        status: 'OPEN',
        comments: [{ author: { name: 'Riya' }, text: 'Still open.' }],
      },
    ],
  };
  const adr = buildAdrMarkdown(session);
  assert.match(adr, /^# ADR: Order summary aggregation/);
  assert.match(adr, /## Context/);
  assert.match(adr, /## Decision/);
  assert.match(adr, /## Consequences/);
  assert.match(adr, /Batch with \$in\./);
  assert.match(adr, /1 thread remain open or marked needs change/);
  assert.doesNotMatch(adr, /Still open\./);
});
