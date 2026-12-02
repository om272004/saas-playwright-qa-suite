import { APIRequestContext, expect } from '@playwright/test';

export const ACCOUNTS = {
  admin: {
    email: 'admin@acme.io',
    password: 'Admin123!',
    name: 'Maya Patel',
    role: 'admin' as const,
  },
  member: {
    email: 'member@acme.io',
    password: 'Member123!',
    name: 'Alex Rivera',
    role: 'member' as const,
  },
};

export async function resetAppState(request: APIRequestContext): Promise<void> {
  const res = await request.post('/api/test/reset');
  expect(res.status(), 'Failed to reset staging app state').toBe(200);
}

export async function loginViaApi(
  request: APIRequestContext,
  account: { email: string; password: string }
): Promise<{
  token: string;
  user: { id: string; email: string; role: 'admin' | 'member'; name: string };
}> {
  const res = await request.post('/api/auth/login', {
    data: { email: account.email, password: account.password },
  });
  expect(res.status(), `API login failed for ${account.email}`).toBe(200);
  return res.json();
}

export function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}