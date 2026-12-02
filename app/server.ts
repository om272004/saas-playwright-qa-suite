import crypto from 'crypto';
import path from 'path';
import express, { Request, Response, NextFunction } from 'express';

const app = express();
const PORT = Number(process.env.PORT || 3100);
const SECRET = 'pulsebill-qa-signing-secret';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

type Role = 'admin' | 'member';
type PlanTier = 'starter' | 'pro';

interface UserAccount {
  id: string;
  email: string;
  password: string;
  name: string;
  role: Role;
}

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: Role;
}

interface Invoice {
  id: string;
  description: string;
  amountCents: number;
  status: 'paid';
  createdAt: string;
}

interface AuthedRequest extends Request {
  user?: { id: string; email: string; role: Role; name: string };
}

const USERS: UserAccount[] = [
  {
    id: 'usr_admin_1',
    email: 'admin@acme.io',
    password: 'Admin123!',
    name: 'Maya Patel',
    role: 'admin',
  },
  {
    id: 'usr_member_1',
    email: 'member@acme.io',
    password: 'Member123!',
    name: 'Alex Rivera',
    role: 'member',
  },
];

const PLANS: Record<PlanTier, { name: string; priceCents: number; seatLimit: number }> = {
  starter: { name: 'Starter', priceCents: 2900, seatLimit: 3 },
  pro: { name: 'Pro', priceCents: 7900, seatLimit: 10 },
};

let currentPlan: PlanTier = 'starter';
let members: TeamMember[] = [];
let invoices: Invoice[] = [];
let nextMemberId = 3;
let nextInvoiceId = 1002;

function resetState(): void {
  currentPlan = 'starter';
  nextMemberId = 3;
  nextInvoiceId = 1002;
  members = [
    { id: 'mem_1', name: 'Maya Patel', email: 'admin@acme.io', role: 'admin' },
    { id: 'mem_2', name: 'Alex Rivera', email: 'member@acme.io', role: 'member' },
  ];
  invoices = [
    {
      id: 'INV-1001',
      description: 'Starter Plan (Monthly)',
      amountCents: 2900,
      status: 'paid',
      createdAt: '2026-11-01T00:00:00Z',
    },
  ];
}

resetState();

function signToken(payload: { id: string; email: string; role: Role; name: string }): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string) {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
  if (sig !== expected) return null;
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const user = verifyToken(token);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized: valid Bearer token required' });
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (req.user?.role !== 'admin') {
    res.status(403).json({ error: 'Forbidden: admin role required' });
    return;
  }
  next();
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'pulsebill' });
});

app.post('/api/test/reset', (_req, res) => {
  resetState();
  res.json({ reset: true });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }
  const account = USERS.find(
    (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.password === password
  );
  if (!account) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }
  const user = { id: account.id, email: account.email, role: account.role, name: account.name };
  res.json({ token: signToken(user), user });
});

app.get('/api/members', requireAuth, (_req, res) => {
  res.json({
    members,
    seatLimit: PLANS[currentPlan].seatLimit,
    seatsUsed: members.length,
  });
});

app.post('/api/members', requireAuth, requireAdmin, (req, res) => {
  const { name, email, role } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'Member name is required' });
    return;
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'Valid email address is required' });
    return;
  }
  const cleanRole: Role = role === 'admin' ? 'admin' : 'member';
  const cleanEmail = email.trim().toLowerCase();

  if (members.some((m) => m.email.toLowerCase() === cleanEmail)) {
    res.status(409).json({ error: 'A team member with this email already exists' });
    return;
  }
  if (members.length >= PLANS[currentPlan].seatLimit) {
    res.status(402).json({
      error: `Seat limit reached (${PLANS[currentPlan].seatLimit}). Upgrade to Pro to add more members.`,
    });
    return;
  }

  const created: TeamMember = {
    id: `mem_${nextMemberId++}`,
    name: name.trim(),
    email: cleanEmail,
    role: cleanRole,
  };
  members.push(created);
  res.status(201).json({ member: created });
});

app.delete('/api/members/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const targetId = String(req.params.id);
  const target = members.find((m) => m.id === targetId);
  if (!target) {
    res.status(404).json({ error: 'Member not found' });
    return;
  }
  if (target.email === req.user?.email) {
    res.status(400).json({ error: 'Cannot remove your own admin account' });
    return;
  }
  members = members.filter((m) => m.id !== targetId);
  res.json({ deletedId: target.id });
});

app.get('/api/billing', requireAuth, (_req, res) => {
  const plan = PLANS[currentPlan];
  res.json({
    plan: currentPlan,
    planName: plan.name,
    priceCents: plan.priceCents,
    seatLimit: plan.seatLimit,
    seatsUsed: members.length,
    invoices,
  });
});

app.post('/api/billing/upgrade', requireAuth, requireAdmin, (req, res) => {
  const { targetPlan, couponCode } = req.body || {};
  if (targetPlan !== 'pro') {
    res.status(400).json({ error: 'Unsupported target plan' });
    return;
  }
  if (currentPlan === 'pro') {
    res.status(409).json({ error: 'Workspace is already on the Pro plan' });
    return;
  }

  let amountCents = PLANS.pro.priceCents;
  let discountApplied = false;

  if (couponCode && typeof couponCode === 'string' && couponCode.trim()) {
    if (couponCode.trim().toUpperCase() === 'LAUNCH20') {
      amountCents = Math.round(amountCents * 0.8);
      discountApplied = true;
    } else {
      res.status(400).json({ error: 'Invalid promo code' });
      return;
    }
  }

  currentPlan = 'pro';
  const invoice: Invoice = {
    id: `INV-${nextInvoiceId++}`,
    description: discountApplied ? 'Pro Plan Upgrade (LAUNCH20 -20%)' : 'Pro Plan Upgrade',
    amountCents,
    status: 'paid',
    createdAt: new Date().toISOString(),
  };
  invoices.unshift(invoice);
  res.json({ plan: currentPlan, seatLimit: PLANS.pro.seatLimit, invoice });
});

app.listen(PORT, () => {
  console.log(`PulseBill SaaS Portal running at http://localhost:${PORT}`);
});