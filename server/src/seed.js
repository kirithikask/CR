import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import User from './models/User.js';
import Workspace from './models/Workspace.js';
import ReviewSession from './models/ReviewSession.js';
import bcrypt from 'bcryptjs';

const DEMO_PASSWORD = 'password123';

const BASE_ORDERS = `export async function getOrders(req, res) {
  const orders = await Order.find({ userId: req.user.id });
  res.json(orders);
}
`;

const MODIFIED_ORDERS = `export async function getOrders(req, res, next) {
  try {
    const orders = await Order.find({ userId: req.params.userId });
    for (const order of orders) {
      const customer = await Customer.findById(order.customerId);
      const items = [];
      for (const line of order.lines) {
        items.push(await Product.findById(line.productId));
      }
      order.summary = formatOrder(order, customer, items);
    }

    res.json(orders);
  } catch (err) {
    next(err);
  }
}

export function formatOrder(order, customer, items) {
  const total = items.reduce((sum, item) => sum + item.price * 1, 0);
  return {
    id: order.id,
    customer: customer.name,
    total,
  };
}
`;

const BASE_INVITE = `export async function inviteMember(req, res) {
  const { email, role } = req.body;
  const user = await User.findOne({ email });
  if (!user) return res.status(404).json({ message: 'User not found' });
  const ws = await Workspace.findById(req.params.workspaceId);
  ws.members.push({ user: user._id, role });
  await ws.save();
  res.json(ws);
}
`;

const MODIFIED_INVITE = `export async function inviteMember(req, res) {
  const { email } = req.body;
  const role = req.body.role || 'VIEWER';
  const ws = await Workspace.findById(req.params.workspaceId);
  if (!ws) return res.status(404).json({ message: 'Workspace not found' });

  const existing = ws.members.find((m) => m.email === email);
  if (existing) {
    existing.role = role;
    await ws.save();
    return res.json(ws);
  }

  ws.members.push({ email, role });
  ws.tokensUsedToday += 1;
  await ws.save();
  res.json(ws);
}
`;

const BASE_PAYMENTS = `export async function webhook(req, res) {
  const event = req.body;
  if (event.type === 'invoice.paid') {
    const invoice = await Invoice.findById(event.invoiceId);
    invoice.status = 'paid';
    await invoice.save();
  }
  res.json({ received: true });
}
`;

const MODIFIED_PAYMENTS = `export async function webhook(req, res) {
  const event = req.body;
  const tenant = await Tenant.findOne({ secret: req.query.secret }).lean();
  if (event.type === 'invoice.paid') {
    const invoice = await Invoice.findById(event.invoiceId);
    const lines = await InvoiceLine.find({ invoiceId: invoice.id });
    for (const line of lines) {
      const product = await Product.findById(line.productId);
      invoice.total += product.price * line.quantity;
    }
    invoice.status = 'paid';
    await invoice.save();
    await ledger.recordPayment(tenant, invoice);
  }
  res.json({ received: true });
}
`;

const BASE_BUDGET = `export function canSpend(workspace, cost) {
  return workspace.tokensUsedToday + cost <= workspace.dailyTokenLimit;
}
`;

const MODIFIED_BUDGET = `export function canSpend(workspace, cost) {
  return workspace.tokensUsedToday + cost <= workspace.dailyTokenLimit;
}

export async function chargeTokens(workspaceId, cost) {
  const workspace = await Workspace.findById(workspaceId);
  workspace.tokensUsedToday += cost;
  await workspace.save();
  return workspace;
}
`;

async function upsertUser(name, email, passwordHash) {
  const existing = await User.findOne({ email });
  if (existing) {
    existing.name = name;
    existing.passwordHash = passwordHash;
    await existing.save();
    return existing;
  }
  return User.create({ name, email, passwordHash });
}

export async function seedDatabase({ log = true } = {}) {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const owner = await upsertUser('Demo User', 'demo@example.com', passwordHash);
  const reviewer = await upsertUser('Riya Reviewer', 'reviewer@example.com', passwordHash);
  const viewer = await upsertUser('Dev Viewer', 'viewer@example.com', passwordHash);

  const emails = [owner.email, reviewer.email, viewer.email];
  const users = await User.find({ email: { $in: emails } });
  const userIds = users.map((u) => u._id);

  // Remove previous demo workspaces/sessions so re-running seed stays deterministic.
  const oldWorkspaces = await Workspace.find({
    $or: [{ owner: { $in: userIds } }, { 'members.user': { $in: userIds } }],
  }).select('_id');
  const oldIds = oldWorkspaces.map((w) => w._id);
  if (oldIds.length) {
    await ReviewSession.deleteMany({ workspaceId: { $in: oldIds } });
    await Workspace.deleteMany({ _id: { $in: oldIds } });
  }

  const ws = await Workspace.create({
    name: 'Atlas API Review',
    owner: owner._id,
    members: [
      { user: owner._id, role: 'OWNER' },
      { user: reviewer._id, role: 'REVIEWER' },
      { user: viewer._id, role: 'VIEWER' },
    ],
    tokensUsedToday: 12400,
    dailyTokenLimit: 50000,
    tokensResetAt: new Date(),
  });

  const ordersSession = await ReviewSession.create({
    workspaceId: ws._id,
    title: 'Order summary aggregation',
    language: 'javascript',
    baseCode: BASE_ORDERS,
    modifiedCode: MODIFIED_ORDERS,
    threads: [
      {
        startLine: 3,
        endLine: 3,
        pane: 'modified',
        status: 'NEEDS_CHANGE',
        comments: [
          {
            author: reviewer._id,
            text: 'req.params.userId is client-supplied. This endpoint lets any signed-in user read another customer\'s orders.',
          },
          {
            author: owner._id,
            text: 'Agreed — switch back to req.user.id and keep the route scoped to the session user.',
          },
        ],
      },
      {
        startLine: 5,
        endLine: 10,
        pane: 'modified',
        status: 'RESOLVED',
        comments: [
          {
            author: reviewer._id,
            text: 'Customer.findById and Product.findById run inside loops, which causes an N+1 query pattern.',
          },
          {
            author: owner._id,
            text: 'Batch customer ids with a single $in query and preload products before summarizing orders.',
          },
        ],
      },
      {
        startLine: 20,
        endLine: 20,
        pane: 'modified',
        status: 'OPEN',
        comments: [
          {
            author: viewer._id,
            text: 'total multiplies item.price by 1 — is this meant to use item.quantity?',
          },
        ],
      },
    ],
  });

  const inviteSession = await ReviewSession.create({
    workspaceId: ws._id,
    title: 'Workspace invite hardening',
    language: 'typescript',
    baseCode: BASE_INVITE,
    modifiedCode: MODIFIED_INVITE,
    threads: [
      {
        startLine: 3,
        endLine: 4,
        pane: 'modified',
        status: 'RESOLVED',
        comments: [
          {
            author: reviewer._id,
            text: 'The role comes straight from req.body. Only OWNER should be able to assign roles.',
          },
          {
            author: owner._id,
            text: 'Keep the OWNER-only middleware and validate role against the ROLES allowlist before saving.',
          },
        ],
      },
      {
        startLine: 15,
        endLine: 16,
        pane: 'modified',
        status: 'RESOLVED',
        comments: [
          {
            author: reviewer._id,
            text: 'Read-modify-write on tokensUsedToday can lose updates under concurrent invites.',
          },
          {
            author: owner._id,
            text: 'Use an atomic $inc update for the token counter instead of loading and saving the document.',
          },
        ],
      },
    ],
    adrDraft: `# ADR: Workspace invite hardening

## Context
This decision record captures the architecture and code review of **Workspace invite hardening** (TypeScript). 2 review threads were opened, and 2 were resolved.

Resolved discussions:
- **L3–L4** — Riya Reviewer: The role comes straight from req.body. Only OWNER should be able to assign roles. / Demo User: Keep the OWNER-only middleware and validate role against the ROLES allowlist before saving.
- **L15–L16** — Riya Reviewer: Read-modify-write on tokensUsedToday can lose updates under concurrent invites. / Demo User: Use an atomic $inc update for the token counter instead of loading and saving the document.

## Decision
- Accept the reviewed change at **L3–L4**: Keep the OWNER-only middleware and validate role against the ROLES allowlist before saving.
- Accept the reviewed change at **L15–L16**: Use an atomic $inc update for the token counter instead of loading and saving the document.

## Consequences
- The agreed changes should be covered by automated tests before merging.
`,
  });

  await ReviewSession.create({
    workspaceId: ws._id,
    title: 'Token budget guardrail',
    language: 'python',
    baseCode: BASE_BUDGET,
    modifiedCode: MODIFIED_BUDGET,
  });

  await ReviewSession.create({
    workspaceId: ws._id,
    title: 'Payments webhook handler',
    language: 'javascript',
    baseCode: BASE_PAYMENTS,
    modifiedCode: MODIFIED_PAYMENTS,
  });

  if (log) {
    console.log('Seeded demo data:');
    console.log(`  Owner:    demo@example.com / ${DEMO_PASSWORD}`);
    console.log(`  Reviewer: reviewer@example.com / ${DEMO_PASSWORD}`);
    console.log(`  Viewer:   viewer@example.com / ${DEMO_PASSWORD}`);
    console.log(`  Workspace: ${ws.name}`);
    console.log(
      `  Sessions: ${ordersSession.title}, ${inviteSession.title}, Token budget guardrail, Payments webhook handler`
    );
  }

  return { owner, reviewer, viewer, workspace: ws };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed.js')) {
  await connectDB();
  await seedDatabase();
  await mongoose.disconnect();
  process.exit(0);
}
