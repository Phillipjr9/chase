/**
 * Regression test guarding the "no hardcoded / mock customer data" rule:
 * - A freshly enrolled customer gets an empty brokerage, empty budgets,
 *   an un-enrolled credit file and no invented routing/account numbers.
 * - Brokerage cash only appears after real money is moved in from a Chase deposit account.
 * - A 401(k) created without a chosen employer has no plan sponsor recorded.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.TEST_PORT || 3121);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT_USER = 'superadmin@chase.test';
const ROOT_PASS = 'SuperRootPassword123!';
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chase-no-fabricated-'));
const dbFile = path.join(tempDir, 'db.json');

const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    CHASE_DB_PATH: dbFile,
    CHASE_ADMIN_USERNAME: ROOT_USER,
    CHASE_ADMIN_PASSWORD: ROOT_PASS,
    ADMIN_SESSION_SECRET: 'no-fabricated-data-secret-0123456789',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      /* still starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('Server did not start in time');
}

async function api(route, { method = 'GET', body, token, expected = 200 } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${route}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  assert.equal(res.status, expected, `${method} ${route} expected ${expected}, got ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

try {
  await waitForHealth();
  const adminToken = (await api('/api/admin/login', {
    method: 'POST',
    body: { username: ROOT_USER, password: ROOT_PASS },
  })).token;

  /* 1. Self-enrolled customer starts with nothing invented. */
  const username = `clean-${Date.now()}`;
  const registered = await api('/api/auth/register', {
    method: 'POST',
    expected: 201,
    body: {
      username,
      password: 'cleanPass123!',
      firstName: 'Dana',
      lastName: 'Okafor',
      email: `${username}@example.test`,
      phone: '2125550100',
      address: '1 Main Street',
      city: 'New York',
      state: 'NY',
      zip: '10001',
      product: 'total-checking',
      openingDeposit: 1500,
    },
  });
  const customerToken = registered.token;
  const me = (await api('/api/auth/me', { token: customerToken })).user;

  assert.equal(me.investments?.cash ?? 0, 0, 'a new brokerage account must not be pre-funded');
  assert.deepEqual(me.investments?.holdings ?? [], [], 'a new brokerage account must not hold invented positions');
  assert.deepEqual(me.budgets ?? {}, {}, 'a new customer must not get invented budget categories');
  assert.equal(me.credit?.enrolled, false, 'a new credit file must start un-enrolled');
  assert.equal(Number(me.credit?.score || 0), 0, 'no credit score may be invented');
  assert.deepEqual(me.credit?.history ?? [], [], 'no credit score history may be invented');
  assert.equal(me.accounts[0].routingNumber, undefined, 'routing numbers are never invented');
  assert.equal(me.accounts[0].accountNumber, undefined, 'account numbers are never invented');
  assert.deepEqual(me.scheduledPayments ?? [], [], 'no payments are scheduled on behalf of a new customer');
  assert.deepEqual(me.travelBookings ?? [], [], 'no travel bookings are invented');

  /* 2. Brokerage cash only moves in when the customer funds it. */
  const checking = me.accounts[0];
  const funded = (await api('/api/investments/deposit', {
    method: 'POST',
    token: customerToken,
    body: { accountId: checking.id, amount: 400 },
  })).user;
  const fundedChecking = funded.accounts.find((a) => a.id === checking.id);
  assert.equal(funded.investments.cash, 400, 'brokerage cash must equal the amount really moved in');
  assert.equal(fundedChecking.balance, 1100, 'the funding account must be debited');
  assert.ok(
    fundedChecking.transactions.some((t) => /Self-Directed Investing/.test(t.description) && t.amount === -400),
    'funding the brokerage must post a matching debit'
  );

  await api('/api/investments/deposit', {
    method: 'POST',
    token: customerToken,
    expected: 400,
    body: { accountId: checking.id, amount: 999999 },
  });

  /* 3. A customer-visible admin row reports no credit score until one is recorded. */
  const rows = (await api('/api/admin/users', { token: adminToken })).users;
  const row = rows.find((u) => u.id === me.id);
  assert.equal(row.creditScore, null, 'the admin directory must not report an invented credit score');

  /* 4. A 401(k) opened without choosing an employer records no plan sponsor. */
  const plan = (await api(`/api/admin/users/${me.id}/accounts`, {
    method: 'POST',
    token: adminToken,
    expected: 201,
    body: { type: '401k', name: 'Chase 401(k) Plan', balance: 0 },
  })).account;
  assert.equal(plan.employer, undefined, 'no plan sponsor may be assumed');
  assert.equal(plan.deferralPct, undefined, 'no deferral rate may be assumed');
  assert.equal(plan.matchPct, undefined, 'no employer match may be assumed');

  console.log('No-fabricated-data checks passed: empty brokerage, budgets, credit file and account identifiers; funding moves real money.');
} finally {
  server.kill();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
