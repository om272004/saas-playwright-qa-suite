import { test, expect } from '@playwright/test';
import { z } from 'zod';
import { ACCOUNTS, authHeaders, loginViaApi, resetAppState } from '../../fixtures/apiHelper';

const EmailString = z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);

const ErrorSchema = z.object({
  error: z.string().min(1),
});

const UserSchema = z.object({
  id: z.string().min(1),
  email: EmailString,
  role: z.enum(['admin', 'member']),
  name: z.string().min(1),
});

const LoginResponseSchema = z.object({
  token: z.string().min(10),
  user: UserSchema,
});

const MemberSchema = z.object({
  id: z.string().startsWith('mem_'),
  name: z.string().min(1),
  email: EmailString,
  role: z.enum(['admin', 'member']),
});

const MembersListSchema = z.object({
  members: z.array(MemberSchema),
  seatLimit: z.number().int().positive(),
  seatsUsed: z.number().int().nonnegative(),
});

const InvoiceSchema = z.object({
  id: z.string().startsWith('INV-'),
  description: z.string().min(1),
  amountCents: z.number().int().positive(),
  status: z.literal('paid'),
  createdAt: z.string().min(1),
});

const BillingSchema = z.object({
  plan: z.enum(['starter', 'pro']),
  planName: z.enum(['Starter', 'Pro']),
  priceCents: z.number().int().positive(),
  seatLimit: z.number().int().positive(),
  seatsUsed: z.number().int().nonnegative(),
  invoices: z.array(InvoiceSchema).min(1),
});

const UpgradeResponseSchema = z.object({
  plan: z.literal('pro'),
  seatLimit: z.literal(10),
  invoice: InvoiceSchema,
});

test.describe('PulseBill REST API Contracts & Security', () => {
  test.beforeEach(async ({ request }) => {
    await resetAppState(request);
  });

  test('auth login returns valid schema and rejects invalid credentials or missing tokens', async ({
    request,
  }) => {
    // Valid login matches contract
    const validRes = await request.post('/api/auth/login', {
      data: { email: ACCOUNTS.admin.email, password: ACCOUNTS.admin.password },
    });
    expect(validRes.status()).toBe(200);
    const parsed = LoginResponseSchema.parse(await validRes.json());
    expect(parsed.user.role).toBe('admin');

    // Bad password returns 401
    const badRes = await request.post('/api/auth/login', {
      data: { email: ACCOUNTS.admin.email, password: 'WrongPassword!' },
    });
    expect(badRes.status()).toBe(401);
    ErrorSchema.parse(await badRes.json());

    // Unauthenticated access to protected endpoints returns 401
    for (const endpoint of ['/api/members', '/api/billing']) {
      const unauthRes = await request.get(endpoint);
      expect(unauthRes.status(), `Expected 401 on ${endpoint}`).toBe(401);
      ErrorSchema.parse(await unauthRes.json());
    }
  });

  test('RBAC: standard member can read workspace data but receives 403 on admin mutations', async ({
    request,
  }) => {
    const { token } = await loginViaApi(request, ACCOUNTS.member);
    const headers = authHeaders(token);

    // Read endpoints succeed with valid schemas
    const membersRes = await request.get('/api/members', { headers });
    expect(membersRes.status()).toBe(200);
    MembersListSchema.parse(await membersRes.json());

    const billingRes = await request.get('/api/billing', { headers });
    expect(billingRes.status()).toBe(200);
    BillingSchema.parse(await billingRes.json());

    // Admin-only mutations strictly return 403 Forbidden
    const createRes = await request.post('/api/members', {
      headers,
      data: { name: 'Unauthorized Invite', email: 'unauth@acme.io', role: 'member' },
    });
    expect(createRes.status()).toBe(403);
    ErrorSchema.parse(await createRes.json());

    const deleteRes = await request.delete('/api/members/mem_1', { headers });
    expect(deleteRes.status()).toBe(403);
    ErrorSchema.parse(await deleteRes.json());

    const upgradeRes = await request.post('/api/billing/upgrade', {
      headers,
      data: { targetPlan: 'pro' },
    });
    expect(upgradeRes.status()).toBe(403);
    ErrorSchema.parse(await upgradeRes.json());
  });

  test('team management enforces validation, duplicate emails, 3-seat cap, and self-delete guard', async ({
    request,
  }) => {
    const { token } = await loginViaApi(request, ACCOUNTS.admin);
    const headers = authHeaders(token);

    // Invalid email payload -> 400
    const badEmailRes = await request.post('/api/members', {
      headers,
      data: { name: 'Bad Email', email: 'not-an-email', role: 'member' },
    });
    expect(badEmailRes.status()).toBe(400);
    ErrorSchema.parse(await badEmailRes.json());

    // Adding 3rd member succeeds (Starter plan allows 3 seats; 2 are seeded)
    const thirdRes = await request.post('/api/members', {
      headers,
      data: { name: 'Jordan Lee', email: 'jordan@acme.io', role: 'member' },
    });
    expect(thirdRes.status()).toBe(201);
    const thirdBody = z.object({ member: MemberSchema }).parse(await thirdRes.json());
    expect(thirdBody.member.email).toBe('jordan@acme.io');

    // Duplicate email -> 409 Conflict
    const dupRes = await request.post('/api/members', {
      headers,
      data: { name: 'Jordan Duplicate', email: 'JORDAN@acme.io', role: 'member' },
    });
    expect(dupRes.status()).toBe(409);
    ErrorSchema.parse(await dupRes.json());

    // 4th member hits Starter 3-seat limit -> 402 Payment Required
    const capRes = await request.post('/api/members', {
      headers,
      data: { name: 'Taylor Brooks', email: 'taylor@acme.io', role: 'member' },
    });
    expect(capRes.status()).toBe(402);
    const capErr = ErrorSchema.parse(await capRes.json());
    expect(capErr.error).toContain('Seat limit reached');

    // Admin cannot delete own account -> 400
    const selfDelRes = await request.delete('/api/members/mem_1', { headers });
    expect(selfDelRes.status()).toBe(400);
    ErrorSchema.parse(await selfDelRes.json());

    // Non-existent member -> 404
    const notFoundRes = await request.delete('/api/members/mem_9999', { headers });
    expect(notFoundRes.status()).toBe(404);
    ErrorSchema.parse(await notFoundRes.json());
  });

  test('Pro upgrade applies LAUNCH20 20% discount, unlocks 10 seats, and blocks double upgrades', async ({
    request,
  }) => {
    const { token } = await loginViaApi(request, ACCOUNTS.admin);
    const headers = authHeaders(token);

    // Invalid coupon -> 400
    const badCouponRes = await request.post('/api/billing/upgrade', {
      headers,
      data: { targetPlan: 'pro', couponCode: 'FAKE99' },
    });
    expect(badCouponRes.status()).toBe(400);
    ErrorSchema.parse(await badCouponRes.json());

    // Valid upgrade with LAUNCH20 -> $79.00 * 0.8 = $63.20 (6320 cents)
    const upgradeRes = await request.post('/api/billing/upgrade', {
      headers,
      data: { targetPlan: 'pro', couponCode: 'launch20' },
    });
    expect(upgradeRes.status()).toBe(200);
    const upgraded = UpgradeResponseSchema.parse(await upgradeRes.json());
    expect(upgraded.invoice.amountCents).toBe(6320);
    expect(upgraded.invoice.description).toContain('LAUNCH20');

    // Second upgrade attempt -> 409 Conflict
    const repeatRes = await request.post('/api/billing/upgrade', {
      headers,
      data: { targetPlan: 'pro' },
    });
    expect(repeatRes.status()).toBe(409);
    ErrorSchema.parse(await repeatRes.json());

    // Seat cap is now unlocked: 3rd and 4th members both succeed
    const m3 = await request.post('/api/members', {
      headers,
      data: { name: 'Jordan Lee', email: 'jordan@acme.io', role: 'member' },
    });
    const m4 = await request.post('/api/members', {
      headers,
      data: { name: 'Taylor Brooks', email: 'taylor@acme.io', role: 'member' },
    });
    expect(m3.status()).toBe(201);
    expect(m4.status()).toBe(201);
  });
});