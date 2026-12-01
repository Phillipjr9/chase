/**
 * Regression test for:
 * - 401(k) plan loans (borrow against the balance, repay it)
 * - 401(k) rollovers between plans
 * - Plan administration fees driven by a configured feePct
 * - Self-service Chase Credit Journey enrollment
 * - System support phone number: public config + super-admin-only editing
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.TEST_PORT || 3123);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT_USER = 'superadmin@chase.test';
const ROOT_PASS = 'SuperRootPassword123!';
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chase-plan-actions-'));
const dbFile = path.join(tempDir, 'db.json');

const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    CHASE_DB_PATH: dbFile,
    CHASE_ADMIN_USERNAME: ROOT_USER,
    CHASE_ADMIN_PASSWORD: ROOT_PASS,
    ADMIN_SESSION_SECRET: 'plan-actions-secret-0123456789',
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
  const rootToken = (await api('/api/admin/login', {
    method: 'POST',
    body: { username: ROOT_USER, password: ROOT_PASS },
  })).token;

  /* ---------------------------------------------------------------- support phone */
  const initialConfig = await api('/api/config');
  assert.equal(typeof initialConfig.supportPhone, 'string', 'public config must expose the support phone');

  const updatedSettings = (await api('/api/admin/settings', {
    method: 'PUT',
    token: rootToken,
    body: {
      settings: {
        allowEnrollment: true,
        allowCustomerPasswordReset: true,
        supportPhone: '1-833-555-0100',
        supportTdd: '1-833-555-0199',
      },
    },
  })).settings;
  assert.equal(updatedSettings.supportPhone, '1-833-555-0100');
  const publicAfter = await api('/api/config');
  assert.equal(publicAfter.supportPhone, '1-833-555-0100', 'the public config must reflect the saved number');
  assert.equal(publicAfter.supportTdd, '1-833-555-0199');

  const staffName = `staff-${Date.now()}`;
  const staffPass = 'StaffPassword123!';
  await api('/api/admin/admins', {
    method: 'POST',
    token: rootToken,
    expected: 201,
    body: { username: staffName, password: staffPass, fullName: 'Staff Admin', role: 'admin' },
  });
  const staffToken = (await api('/api/admin/login', {
    method: 'POST',
    body: { username: staffName, password: staffPass },
  })).token;
  await api('/api/admin/settings', {
    method: 'PUT',
    token: staffToken,
    expected: 403,
    body: {
      settings: {
        allowEnrollment: true,
        allowCustomerPasswordReset: true,
        supportPhone: '1-900-000-0000',
      },
    },
  });
  const stillPublic = await api('/api/config');
  assert.equal(stillPublic.supportPhone, '1-833-555-0100', 'another admin must not be able to change the number');
  await api('/api/admin/settings', {
    method: 'PUT',
    expected: 401,
    body: { settings: { allowEnrollment: true, allowCustomerPasswordReset: true, supportPhone: '1-900-000-0000' } },
  });

  /* ------------------------------------------------------------- customer & plans */
  const username = `plans-${Date.now()}`;
  const created = await api('/api/admin/users', {
    method: 'POST',
    token: rootToken,
    expected: 201,
    body: { username, fullName: 'Plan Customer', email: `${username}@example.test`, password: 'planPass123!' },
  });
  const userId = created.user.id;

  const checking = (await api(`/api/admin/users/${userId}/accounts`, {
    method: 'POST',
    token: rootToken,
    expected: 201,
    body: { type: 'checking', name: 'Chase Total Checking', balance: 12000 },
  })).account;
  const planA = (await api(`/api/admin/users/${userId}/accounts`, {
    method: 'POST',
    token: rootToken,
    expected: 201,
    body: {
      type: '401k',
      name: 'Primary 401(k)',
      balance: 40000,
      apr: 6,
      loanApr: 5,
      feePct: 1,
      employer: 'Nike',
      openedDate: '2016-01-04',
    },
  })).account;
  const planB = (await api(`/api/admin/users/${userId}/accounts`, {
    method: 'POST',
    token: rootToken,
    expected: 201,
    body: { type: '401k', name: 'Former Employer Plan', balance: 15000, openedDate: '2018-06-01' },
  })).account;
  assert.equal(planA.loanApr, 5, 'loan APR must be stored');
  assert.equal(planA.feePct, 1, 'plan fee must be stored');

  const customerToken = (await api('/api/auth/login', {
    method: 'POST',
    body: { username, password: 'planPass123!' },
  })).token;

  /* ------------------------------------------------------------------------ loan */
  const loanRes = await api('/api/retirement/loan', {
    method: 'POST',
    token: customerToken,
    expected: 201,
    body: { accountId: planA.id, destinationAccountId: checking.id, amount: 5000, termMonths: 24 },
  });
  const loan = loanRes.loan;
  assert.equal(loan.outstanding, 5000);
  assert.equal(loan.termMonths, 24);
  assert.ok(loan.monthlyPayment > 0, 'loan needs a monthly payment');
  const afterLoanPlan = loanRes.user.accounts.find((a) => a.id === planA.id);
  const afterLoanChecking = loanRes.user.accounts.find((a) => a.id === checking.id);
  assert.equal(afterLoanPlan.balance, 35000, 'the plan must be debited by the loan');
  assert.equal(afterLoanChecking.balance, 17000, 'the loan proceeds must land in checking');
  assert.ok(
    afterLoanPlan.transactions.some((t) => /plan loan disbursement/.test(t.description) && t.amount === -5000),
    'the plan must show the disbursement'
  );
  assert.ok(
    afterLoanChecking.transactions.some((t) => /loan proceeds/.test(t.description) && t.amount === 5000),
    'checking must show the loan proceeds'
  );

  await api('/api/retirement/loan', {
    method: 'POST',
    token: customerToken,
    expected: 400,
    body: { accountId: planA.id, destinationAccountId: checking.id, amount: 40000, termMonths: 24 },
  });

  const repaid = await api('/api/retirement/loan/repay', {
    method: 'POST',
    token: customerToken,
    body: { accountId: planA.id, loanId: loan.id, sourceAccountId: checking.id, amount: 5000 },
  });
  const repaidPlan = repaid.user.accounts.find((a) => a.id === planA.id);
  const repaidChecking = repaid.user.accounts.find((a) => a.id === checking.id);
  assert.equal(repaidPlan.loans[0].status, 'repaid', 'a full repayment closes the loan');
  assert.equal(repaidPlan.loans[0].outstanding, 0);
  assert.equal(repaidPlan.balance, 40000, 'the plan balance returns to its pre-loan value');
  assert.equal(repaidChecking.balance, 12000);

  /* -------------------------------------------------------------------- rollover */
  const rolled = await api('/api/retirement/rollover', {
    method: 'POST',
    token: customerToken,
    body: { fromAccountId: planB.id, toAccountId: planA.id, amount: 5000 },
  });
  const rolledA = rolled.user.accounts.find((a) => a.id === planA.id);
  const rolledB = rolled.user.accounts.find((a) => a.id === planB.id);
  assert.equal(rolledA.balance, 45000, 'the receiving plan gains the rollover');
  assert.equal(rolledB.balance, 10000, 'the sending plan loses the rollover');
  assert.ok(rolledA.transactions.some((t) => /Rollover in/.test(t.description)));
  assert.ok(rolledB.transactions.some((t) => /Rollover out/.test(t.description)));
  await api('/api/retirement/rollover', {
    method: 'POST',
    token: customerToken,
    expected: 400,
    body: { fromAccountId: planA.id, toAccountId: planA.id, amount: 100 },
  });

  /* ------------------------------------------------------------------ plan fees */
  const generated = await api(`/api/admin/users/${userId}/generate-transactions`, {
    method: 'POST',
    token: rootToken,
    body: { startDate: isoDaysAgo(120), endDate: today, cadence: 'monthly', perPeriod: 1, accountId: planA.id, randomize: false },
  });
  const feeRows = generated.user.accounts
    .find((a) => a.id === planA.id)
    .transactions.filter((t) => /Plan administration fee/.test(t.description));
  assert.ok(feeRows.length > 0, 'a plan with a configured fee must post administration fees');
  assert.ok(feeRows.every((t) => t.amount < 0), 'fees must reduce the plan balance');

  const plainPlanRows = generated.user.accounts
    .find((a) => a.id === planB.id)
    .transactions.filter((t) => /Plan administration fee/.test(t.description));
  assert.equal(plainPlanRows.length, 0, 'plans without a configured fee must not be charged');

  /* ------------------------------------------------------- Credit Journey enroll */
  const enrolled = await api('/api/credit/enroll', { method: 'POST', token: customerToken });
  assert.equal(enrolled.user.credit.enrolled, true, 'self-service enrollment must mark the profile enrolled');
  assert.equal(enrolled.user.credit.score, 0, 'enrollment must not invent a score');
  assert.ok(enrolled.user.credit.enrolledAt, 'enrollment must record when it happened');

  console.log('Plan loan, repayment, rollover, plan fees, credit enrollment and support-phone permissions passed!');
} finally {
  server.kill();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
