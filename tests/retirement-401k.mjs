/**
 * Regression test for 401(k) retirement accounts:
 * - Super admin can open a 401(k) like any other account product
 * - Admin user rows + overview metrics expose retirement balances
 * - History generation produces plan deferrals, employer match and market movement
 * - Plan-scoped runs leave other accounts untouched and stay date-accurate
 * - Unknown account types are still rejected
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.TEST_PORT || 3119);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT_USER = 'superadmin@chase.test';
const ROOT_PASS = 'SuperRootPassword123!';
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chase-401k-test-'));
const dbFile = path.join(tempDir, 'db.json');

const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    CHASE_DB_PATH: dbFile,
    CHASE_ADMIN_USERNAME: ROOT_USER,
    CHASE_ADMIN_PASSWORD: ROOT_PASS,
    ADMIN_SESSION_SECRET: 'retirement-test-secret-0123456789',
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
      /* starting */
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

const isoDaysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
const today = new Date().toISOString().slice(0, 10);

try {
  await waitForHealth();
  const token = (await api('/api/admin/login', { method: 'POST', body: { username: ROOT_USER, password: ROOT_PASS } })).token;

  /* 1. Create a customer plus a checking account and a 401(k) plan. */
  const username = `retirement-${Date.now()}`;
  const created = await api('/api/admin/users', {
    method: 'POST',
    token,
    expected: 201,
    body: { username, fullName: 'Retirement Customer', email: `${username}@example.test`, password: 'retirementPass123!' },
  });
  const userId = created.user.id;

  const checking = (await api(`/api/admin/users/${userId}/accounts`, {
    method: 'POST',
    token,
    expected: 201,
    body: { type: 'checking', name: 'Chase Total Checking', balance: 9000, openedDate: '2015-01-01' },
  })).account;

  const plan = (await api(`/api/admin/users/${userId}/accounts`, {
    method: 'POST',
    token,
    expected: 201,
    body: {
      type: '401k',
      name: 'Chase 401(k) Plan',
      balance: 50000,
      apr: 7,
      openedDate: '2016-03-01',
      employer: 'Northwind Traders',
    },
  })).account;
  assert.equal(plan.type, '401k', '401(k) accounts must be accepted by the admin account endpoint');
  assert.equal(plan.balance, 50000);
  assert.equal(plan.employer, 'Northwind Traders', '401(k) plans must store the chosen employer');

  /* 1b. The plan sponsor can be changed later from the account studio. */
  const repatched = (await api(`/api/admin/users/${userId}/accounts/${plan.id}`, {
    method: 'PUT',
    token,
    body: { account: { employer: 'Initech Systems' } },
  })).user.accounts.find((a) => a.id === plan.id);
  assert.equal(repatched.employer, 'Initech Systems', 'the employer must be editable on an existing plan');

  /* 1c. Plan terms are stored and drive the generator. */
  const withTerms = (await api(`/api/admin/users/${userId}/accounts/${plan.id}`, {
    method: 'PUT',
    token,
    body: { account: { deferralPct: 6, matchPct: 100, vestingPct: 60, beneficiaryName: 'Riley Chen', beneficiaryRelationship: 'Spouse' } },
  })).account;
  assert.equal(withTerms.deferralPct, 6, 'employee deferral percentage must be stored');
  assert.equal(withTerms.matchPct, 100, 'employer match percentage must be stored');
  assert.equal(withTerms.vestingPct, 60, 'vested percentage must be stored');
  assert.equal(withTerms.beneficiaryName, 'Riley Chen', 'beneficiary must be stored');
  assert.equal(withTerms.beneficiaryRelationship, 'Spouse');
  await api(`/api/admin/users/${userId}/accounts/${plan.id}`, {
    method: 'PUT',
    token,
    expected: 400,
    body: { account: { deferralPct: 400 } },
  });

  /* 2. Unknown account types are still rejected. */
  await api(`/api/admin/users/${userId}/accounts`, {
    method: 'POST',
    token,
    expected: 400,
    body: { type: 'pension', name: 'Not a product', balance: 1000 },
  });

  /* 3. Admin surfaces expose the retirement balance. */
  const rows = (await api('/api/admin/users', { token })).users;
  const row = rows.find((u) => u.id === userId);
  assert.equal(row.retirementBalance, 50000, 'user row must report the retirement balance');
  assert.equal(row.depositBalance, 9000, '401(k) balances must not be counted as cash deposits');
  const overview = await api('/api/admin/overview?range=30d', { token });
  assert.ok(overview.metrics.retirementBalances >= 50000, 'overview metrics must include retirement balances');

  /* 4. Plan-scoped generation: only the 401(k) moves, dates stay inside range. */
  const scopedStart = isoDaysAgo(30);
  const scoped = await api(`/api/admin/users/${userId}/generate-transactions`, {
    method: 'POST',
    token,
    body: { startDate: scopedStart, endDate: today, cadence: 'daily', perPeriod: 2, accountId: plan.id, randomize: true },
  });
  assert.ok(scoped.transactionsAdded > 0, 'plan-scoped runs must still generate history');
  const scopedChecking = scoped.user.accounts.find((a) => a.id === checking.id);
  assert.equal(scopedChecking.transactions.length, 0, 'checking must be untouched when the run is scoped to the 401(k)');
  const scopedPlan = scoped.user.accounts.find((a) => a.id === plan.id);
  assert.ok(scopedPlan.transactions.length > 0);
  for (const tx of scopedPlan.transactions) {
    const day = tx.date.slice(0, 10);
    assert.ok(day >= scopedStart && day <= today, `401(k) entry outside the requested range: ${tx.date}`);
    assert.ok(Date.parse(tx.date) <= Date.now() + 1000, `401(k) entry dated in the future: ${tx.date}`);
    assert.equal(tx.category, 'Retirement');
  }
  assert.ok(scopedPlan.balance > 50000, 'plan balance must grow from deferrals');

  /* 5. Full-portfolio generation: deferrals leave checking; plan receives
        employee contributions, employer match and market movement. */
  const fullStart = isoDaysAgo(400);
  const full = await api(`/api/admin/users/${userId}/generate-transactions`, {
    method: 'POST',
    token,
    body: { startDate: fullStart, endDate: today, cadence: 'monthly', perPeriod: 2, accountId: null, randomize: true },
  });
  const fullPlan = full.user.accounts.find((a) => a.id === plan.id);
  const fullChecking = full.user.accounts.find((a) => a.id === checking.id);
  const planRows = fullPlan.transactions;
  assert.ok(
    planRows.some((t) => /Employee 401\(k\) contribution · Initech Systems/.test(t.description)),
    'missing employee 401(k) contributions naming the employer'
  );
  assert.ok(
    planRows.some((t) => /Employer match · Initech Systems/.test(t.description)),
    'missing employer 401(k) match naming the employer'
  );
  const employeeRows = planRows.filter((t) => /Employee 401\(k\) contribution/.test(t.description));
  const matchRows = planRows.filter((t) => /Employer match/.test(t.description));
  const dollarForDollar = matchRows.some((matchRow) =>
    employeeRows.some((row) => Math.abs(Number(row.amount) - Number(matchRow.amount)) < 0.02)
  );
  assert.ok(dollarForDollar, 'a 100% match setting must produce match amounts equal to the deferral');
  assert.ok(planRows.some((t) => /Market (gain|loss) · 401\(k\)/.test(t.description)), 'missing 401(k) market movement');
  assert.ok(
    fullChecking.transactions.some((t) => /401\(k\) deferral · Initech Systems payroll/.test(t.description)),
    'checking must show payroll deferrals leaving the account'
  );
  for (const tx of [...planRows, ...fullChecking.transactions]) {
    const day = tx.date.slice(0, 10);
    assert.ok(day >= fullStart && day <= today, `entry outside the requested range: ${tx.date}`);
  }
  const growthPct = ((fullPlan.balance - 50000) / 50000) * 100;
  assert.ok(growthPct > 0 && growthPct < 80, `implausible plan growth: ${growthPct.toFixed(1)}%`);

  /* 6. The customer banking session sees the plan and its ledger. */
  const login = await api('/api/auth/login', { method: 'POST', body: { username, password: 'retirementPass123!' } });
  const customerPlan = login.user.accounts.find((a) => a.id === plan.id);
  assert.ok(customerPlan, '401(k) must be returned to the customer session');
  assert.equal(customerPlan.transactions.length, planRows.length);

  console.log('401(k) account creation, balances, deferrals, employer match and market history passed!');
} finally {
  server.kill();
  await new Promise((resolve) => setTimeout(resolve, 100));
  fs.rmSync(tempDir, { recursive: true, force: true });
}
