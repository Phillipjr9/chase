/**
 * Super Administrator delegation tests.
 *
 * Verifies that the environment root can:
 *   1. grant a limited administrator FULL Super Administrator access (parity with the root),
 *   2. grant individual Super Administrator powers one at a time,
 * and that every delegated power is enforced server-side, cannot be escalated,
 * and is recorded in the tamper-evident audit trail.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.TEST_PORT || 3124);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT_USER = 'root@chase.test';
const ROOT_PASS = 'RootPassword123!';
const STAFF_PASS = 'StaffPassword123!';
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chase-delegation-test-'));
const dbFile = path.join(tempDir, 'db.json');

const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    CHASE_DB_PATH: dbFile,
    CHASE_ADMIN_USERNAME: ROOT_USER,
    CHASE_ADMIN_PASSWORD: ROOT_PASS,
    ADMIN_SESSION_SECRET: 'delegation-test-secret-0123456789',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      /* starting */
    }
    await new Promise((r) => setTimeout(r, 150));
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

const login = async (username, password) =>
  (await api('/api/admin/login', { method: 'POST', body: { username, password } })).token;

const ALL_FALSE = {
  allCustomers: false,
  manageStaff: false,
  promoteCustomers: false,
  assignOwners: false,
  overdraft: false,
  manageSettings: false,
  backupRestore: false,
  batchEngines: false,
  fullAudit: false,
};

try {
  await waitForHealth();

  /* ------------------------------------------------------------------ */
  /* 1. Root creates staff with different levels of Super Admin access    */
  /* ------------------------------------------------------------------ */
  const root = await login(ROOT_USER, ROOT_PASS);
  const rootMe = await api('/api/admin/me', { token: root });
  assert.equal(rootMe.admin.isSuperAdmin, true);
  assert.equal(rootMe.admin.isRoot, true, 'root is flagged as the environment root');

  const plain = (await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'plain.admin', fullName: 'Plain Admin', password: STAFF_PASS, role: 'admin' },
  })).admin;
  assert.equal(plain.superAdmin, false);
  assert.deepEqual(plain.superPrivileges, ALL_FALSE, 'new staff start with no Super Admin powers');

  const full = (await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'full.admin', fullName: 'Full Delegate', password: STAFF_PASS, role: 'admin', superAdmin: true },
  })).admin;
  assert.equal(full.superAdmin, true);
  assert.ok(Object.values(full.superPrivileges).every(Boolean), 'full access implies every privilege');

  const partial = (await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: {
      username: 'partial.admin', fullName: 'Partial Delegate', password: STAFF_PASS, role: 'admin',
      superPrivileges: { ...ALL_FALSE, allCustomers: true, overdraft: true },
    },
  })).admin;
  assert.equal(partial.superAdmin, false);
  assert.equal(partial.superPrivileges.allCustomers, true);
  assert.equal(partial.superPrivileges.overdraft, true);
  assert.equal(partial.superPrivileges.manageStaff, false);

  const staffManager = (await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: {
      username: 'staff.manager', fullName: 'Staff Manager', password: STAFF_PASS, role: 'admin',
      superPrivileges: { ...ALL_FALSE, manageStaff: true },
    },
  })).admin;

  await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 400,
    body: { username: 'auditor.super', fullName: 'Auditor Super', password: STAFF_PASS, role: 'auditor', superAdmin: true },
  });
  await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 400,
    body: { username: 'auditor.super', fullName: 'Auditor Super', password: STAFF_PASS, role: 'auditor', superPrivileges: { ...ALL_FALSE, overdraft: true } },
  });
  await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 400,
    body: { username: 'bad.super', fullName: 'Bad', password: STAFF_PASS, role: 'admin', superPrivileges: { overdraft: 'yes' } },
  });

  /* A customer owned by root, with a checking account, used for scope checks. */
  const customer = (await api('/api/admin/users', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'root.customer', fullName: 'Root Customer', email: 'root.customer@example.test', password: 'CustomerPass123!' },
  })).user;
  const checking = (await api(`/api/admin/users/${customer.id}/accounts`, {
    method: 'POST', token: root, expected: 201,
    body: { type: 'checking', name: 'Checking', balance: 1000 },
  })).account;

  /* ------------------------------------------------------------------ */
  /* 2. Plain limited admin: unchanged, nothing root-only is reachable   */
  /* ------------------------------------------------------------------ */
  const plainTok = await login('plain.admin', STAFF_PASS);
  const plainMe = await api('/api/admin/me', { token: plainTok });
  assert.equal(plainMe.admin.isSuperAdmin, false);
  assert.equal(plainMe.admin.isRoot, false);
  assert.deepEqual(plainMe.admin.superPrivileges, ALL_FALSE);
  await api(`/api/admin/users/${customer.id}`, { token: plainTok, expected: 404 });
  await api('/api/admin/admins', { token: plainTok, method: 'POST', expected: 403, body: { username: 'x.staff', fullName: 'X', password: STAFF_PASS, role: 'admin' } });
  await api('/api/admin/backup', { token: plainTok, expected: 403 });
  await api('/api/admin/process-scheduled', { method: 'POST', token: plainTok, body: {}, expected: 403 });
  await api('/api/admin/settings', { method: 'PUT', token: plainTok, expected: 403, body: { settings: { allowEnrollment: true, allowCustomerPasswordReset: true } } });
  await api(`/api/admin/users/${customer.id}/accounts/${checking.id}/overdraft`, { method: 'POST', token: plainTok, expected: 404, body: { targetBalance: -500 } });

  /* ------------------------------------------------------------------ */
  /* 3. Full delegate: can do everything the Super Administrator can do  */
  /* ------------------------------------------------------------------ */
  const fullTok = await login('full.admin', STAFF_PASS);
  const fullMe = await api('/api/admin/me', { token: fullTok });
  assert.equal(fullMe.admin.isSuperAdmin, true, 'delegated full Super Administrator access');
  assert.equal(fullMe.admin.isRoot, false, 'but not the environment root');
  assert.ok(Object.values(fullMe.admin.superPrivileges).every(Boolean));

  // Global scope
  const fullUsers = await api('/api/admin/users', { token: fullTok });
  assert.equal(fullUsers.users.length, 1);
  assert.equal(fullUsers.users[0].ownerAdminId, null, 'full delegate sees ownership metadata');

  // Staff lifecycle over ordinary accounts
  const madeByDelegate = (await api('/api/admin/admins', {
    method: 'POST', token: fullTok, expected: 201,
    body: { username: 'made.by.delegate', fullName: 'Made By Delegate', password: STAFF_PASS, role: 'admin' },
  })).admin;
  assert.equal(madeByDelegate.superAdmin, false, 'a delegate-created account never carries Super Admin access');
  await api(`/api/admin/admins/${madeByDelegate.id}`, { method: 'PUT', token: fullTok, body: { status: 'disabled', lockMessage: 'Paused' } });
  await api(`/api/admin/admins/${madeByDelegate.id}`, { method: 'PUT', token: fullTok, body: { status: 'active' } });
  await api(`/api/admin/admins/${madeByDelegate.id}`, { method: 'DELETE', token: fullTok, body: { confirm: true } });

  /* Super Administrator access is the root's alone: even a full delegate cannot mint, change,
   * hand over, or remove it — so the root can never be outvoted by its own delegates. */
  await api('/api/admin/admins', {
    method: 'POST', token: fullTok, expected: 403,
    body: { username: 'minted.by.delegate', fullName: 'Minted', password: STAFF_PASS, role: 'admin', superAdmin: true },
  });
  await api('/api/admin/admins', {
    method: 'POST', token: fullTok, expected: 403,
    body: { username: 'minted.by.delegate', fullName: 'Minted', password: STAFF_PASS, role: 'admin', superPrivileges: { ...ALL_FALSE, overdraft: true } },
  });
  await api(`/api/admin/admins/${plain.id}`, { method: 'PUT', token: fullTok, expected: 403, body: { superAdmin: true } });
  await api(`/api/admin/admins/${plain.id}`, { method: 'PUT', token: fullTok, expected: 403, body: { superPrivileges: { ...ALL_FALSE, manageStaff: true } } });
  // …and cannot touch any account that already holds it (peers, other delegates, or itself)
  await api(`/api/admin/admins/${partial.id}`, { method: 'PUT', token: fullTok, expected: 403, body: { status: 'disabled' } });
  await api(`/api/admin/admins/${partial.id}`, { method: 'PUT', token: fullTok, expected: 403, body: { password: 'TakeoverPassword123!', confirm: true } });
  await api(`/api/admin/admins/${partial.id}`, { method: 'DELETE', token: fullTok, expected: 403, body: { confirm: true } });
  await api(`/api/admin/admins/${partial.id}/link-customer`, { method: 'POST', token: fullTok, expected: 403, body: { mode: 'create', email: 'x@example.test' } });
  await api(`/api/admin/admins/${partial.id}/reassign-customers`, { method: 'POST', token: fullTok, expected: 403, body: { replacementAdminId: null } });
  await api(`/api/admin/admins/${full.id}`, { method: 'PUT', token: fullTok, expected: 403, body: { superAdmin: false } });
  await api(`/api/admin/admins/${full.id}`, { method: 'PUT', token: fullTok, expected: 403, body: { status: 'disabled' } });
  await api(`/api/admin/admins/${full.id}`, { method: 'DELETE', token: fullTok, expected: 403, body: { confirm: true } });
  const untouched = (await api('/api/admin/admins', { token: root })).admins;
  assert.equal(untouched.find((a) => a.id === partial.id).status, 'active', 'blocked delegate edits changed nothing');
  assert.equal(untouched.find((a) => a.id === plain.id).superAdmin, false, 'blocked delegate grants changed nothing');
  assert.equal(untouched.some((a) => a.username === 'minted.by.delegate'), false, 'no account was minted');

  // A delegate cannot sideline a Super Administrator through their linked personal profile either
  const linkedSuper = await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'linked.super', fullName: 'Linked Super', password: STAFF_PASS, role: 'admin', createCustomerProfile: true, email: 'linked.super@example.test', superAdmin: true },
  });
  const linkedSuperUserId = linkedSuper.user.id;
  await api(`/api/admin/users/${linkedSuperUserId}`, { method: 'PUT', token: fullTok, expected: 403, body: { user: { ...linkedSuper.user, status: 'suspended' } } });
  await api(`/api/admin/users/${linkedSuperUserId}/reset-password`, { method: 'POST', token: fullTok, expected: 403, body: { password: 'TakeoverPassword123!', confirm: true } });
  await api(`/api/admin/users/${linkedSuperUserId}/revoke-sessions`, { method: 'POST', token: fullTok, expected: 403, body: {} });
  await api(`/api/admin/users/${linkedSuperUserId}/impersonate`, { method: 'POST', token: fullTok, expected: 403, body: {} });
  await api('/api/admin/users/bulk', { method: 'POST', token: fullTok, expected: 403, body: { ids: [linkedSuperUserId], action: 'suspend' } });
  // …but the linked Super Administrator keeps self-service over their own profile
  const linkedSuperTok = await login('linked.super', STAFF_PASS);
  assert.equal((await api('/api/admin/me', { token: linkedSuperTok })).admin.isSuperAdmin, true, 'the linked delegate can still sign in');
  await api(`/api/admin/users/${linkedSuperUserId}`, { method: 'PUT', token: linkedSuperTok, body: { user: { ...linkedSuper.user, fullName: 'Linked Super Updated' } } });

  // Promotion + ownership
  const promoteTarget = (await api('/api/admin/users', {
    method: 'POST', token: fullTok, expected: 201,
    body: { username: 'promote.me', fullName: 'Promote Me', email: 'promote.me@example.test', password: 'CustomerPass123!' },
  })).user;
  const promoted = (await api(`/api/admin/users/${promoteTarget.id}/promote`, { method: 'POST', token: fullTok, expected: 201, body: { confirm: true, role: 'admin' } })).admin;
  assert.equal(promoted.superAdmin, false, 'promotion never carries Super Admin access');
  await api(`/api/admin/users/${customer.id}/assign-admin`, { method: 'PUT', token: fullTok, body: { adminId: plain.id } });
  assert.equal((await api('/api/admin/users', { token: plainTok })).users.length, 1, 'ownership assignment moved the customer to the plain admin');
  await api(`/api/admin/users/${customer.id}/assign-admin`, { method: 'PUT', token: fullTok, body: { adminId: null } });

  // Overdraft + uncapped amounts
  const overdraftRes = await api(`/api/admin/users/${customer.id}/accounts/${checking.id}/overdraft`, {
    method: 'POST', token: fullTok, body: { targetBalance: -250000, recordTransaction: false },
  });
  assert.equal(overdraftRes.newBalance, -250000, 'full delegate can overdraft to any amount');

  // Settings, backup, batch engines, full audit
  await api('/api/admin/settings', {
    method: 'PUT', token: fullTok,
    body: { settings: { allowEnrollment: true, allowCustomerPasswordReset: true, supportPhone: '1-800-555-0100' } },
  });
  const backup = await api('/api/admin/backup', { token: fullTok });
  assert.equal(backup.format, 'chase-simulator-backup-v1');
  // Staff records are the root's alone: a delegate's export carries none of them, and withholds the
  // shared password of every linked staff profile (that hash is also the staff member's admin hash).
  assert.equal(backup.staffIncluded, false, 'delegate export is marked customers-only');
  assert.deepEqual(backup.adminAccounts, [], 'delegate export contains no staff records');
  const exportedLinked = backup.users.find((u) => u.id === linkedSuperUserId);
  assert.equal(exportedLinked.passwordHash, null, 'linked staff password is withheld from delegate exports');
  assert.ok(backup.users.some((u) => u.id === customer.id && typeof u.passwordHash === 'string'), 'ordinary customers keep their credentials');
  const rootBackup = await api('/api/admin/backup', { token: root });
  assert.equal(rootBackup.staffIncluded, true);
  assert.ok(rootBackup.adminAccounts.some((a) => a.id === full.id), 'the root export still contains staff records');
  assert.ok(rootBackup.users.find((u) => u.id === linkedSuperUserId).passwordHash.includes(':'));
  // Even the root cannot restore "with staff" from a customers-only file — that must never wipe the staff table
  await api('/api/admin/backup', {
    method: 'POST', token: root, expected: 409,
    body: { ...backup, confirmText: 'RESTORE SIMULATOR BACKUP', restoreAdmins: true },
  });
  assert.ok((await api('/api/admin/admins', { token: root })).admins.some((a) => a.id === full.id), 'staff table untouched');
  await api('/api/admin/process-scheduled', { method: 'POST', token: fullTok, body: {} });
  await api('/api/admin/month-end-close', { method: 'POST', token: fullTok, body: {} });
  const fullAudit = await api('/api/admin/audit?limit=5000', { token: fullTok });
  assert.equal(fullAudit.integrity.valid, true, 'full delegate receives the integrity proof');
  assert.ok(fullAudit.audit.some((e) => e.actor === 'plain.admin'), 'full delegate sees other operators in the audit trail');
  const fullOverview = await api('/api/admin/overview', { token: fullTok });
  assert.ok(fullOverview.analytics.system, 'full delegate receives system telemetry');

  // The environment root identity stays untouchable
  await api('/api/admin/me/revoke-all-sessions', { method: 'POST', token: fullTok, body: {}, expected: 403 });
  await api('/api/admin/admins/__root__', { method: 'PUT', token: fullTok, expected: 403, body: { supportContact: { email: 'x@example.test', phone: '1-800-555-0100' } } });
  await api('/api/admin/admins/__root__', { method: 'PUT', token: fullTok, expected: 403, body: { status: 'disabled' } });
  await api('/api/admin/admins/__root__', { method: 'DELETE', token: fullTok, body: { confirm: true }, expected: 403 });
  await api('/api/admin/me/password', { method: 'PUT', token: fullTok, expected: 200, body: { currentPassword: STAFF_PASS, newPassword: 'NewStaffPassword123!', confirm: true } });
  assert.equal((await api('/api/admin/me', { token: fullTok, expected: 401 })).error, 'Admin sign-in required.');

  /* ------------------------------------------------------------------ */
  /* 4. Partial delegate: only the chosen powers                         */
  /* ------------------------------------------------------------------ */
  const partialTok = await login('partial.admin', STAFF_PASS);
  const partialMe = await api('/api/admin/me', { token: partialTok });
  assert.equal(partialMe.admin.isSuperAdmin, false);
  assert.equal(partialMe.admin.superPrivileges.allCustomers, true);
  assert.equal(partialMe.admin.superPrivileges.overdraft, true);
  assert.equal(partialMe.admin.superPrivileges.manageStaff, false);

  const partialUsers = await api('/api/admin/users', { token: partialTok });
  assert.equal(partialUsers.users.length, 3, 'all-customers privilege reveals the whole book');
  const partialOverdraft = await api(`/api/admin/users/${customer.id}/accounts/${checking.id}/overdraft`, {
    method: 'POST', token: partialTok, body: { targetBalance: -1000, recordTransaction: false },
  });
  assert.equal(partialOverdraft.newBalance, -1000, 'overdraft privilege lets a limited admin overdraft');

  await api('/api/admin/admins', { method: 'POST', token: partialTok, expected: 403, body: { username: 'nope.staff', fullName: 'Nope', password: STAFF_PASS, role: 'admin' } });
  await api(`/api/admin/admins/${plain.id}`, { method: 'PUT', token: partialTok, expected: 403, body: { status: 'disabled' } });
  await api('/api/admin/backup', { token: partialTok, expected: 403 });
  await api('/api/admin/process-scheduled', { method: 'POST', token: partialTok, body: {}, expected: 403 });
  await api('/api/admin/settings', { method: 'PUT', token: partialTok, expected: 403, body: { settings: { allowEnrollment: false, allowCustomerPasswordReset: true } } });
  await api(`/api/admin/users/${promoteTarget.id}/promote`, { method: 'POST', token: partialTok, expected: 403, body: { confirm: true, role: 'admin' } });
  await api(`/api/admin/users/${customer.id}/assign-admin`, { method: 'PUT', token: partialTok, expected: 403, body: { adminId: partial.id } });
  const partialAudit = await api('/api/admin/audit?limit=5000', { token: partialTok });
  assert.equal(partialAudit.integrity, undefined, 'no integrity proof without the full-audit privilege');
  assert.ok(partialAudit.audit.every((e) => e.actor === 'partial.admin'), 'partial delegate only sees their own audit entries');
  assert.equal((await api('/api/admin/admins', { token: partialTok })).admins.length, 0, 'no staff directory without staff/ownership/promotion powers');

  /* ------------------------------------------------------------------ */
  /* 5. Staff manager: manages staff but cannot mint Super Administrators */
  /* ------------------------------------------------------------------ */
  const managerTok = await login('staff.manager', STAFF_PASS);
  const managed = (await api('/api/admin/admins', {
    method: 'POST', token: managerTok, expected: 201,
    body: { username: 'managed.staff', fullName: 'Managed Staff', password: STAFF_PASS, role: 'admin' },
  })).admin;
  assert.equal(managed.superAdmin, false);
  await api(`/api/admin/admins/${managed.id}`, { method: 'PUT', token: managerTok, body: { status: 'disabled', lockMessage: 'Paused' } });
  await api(`/api/admin/admins/${managed.id}`, { method: 'DELETE', token: managerTok, body: { confirm: true } });

  // Escalation attempts are refused
  await api('/api/admin/admins', {
    method: 'POST', token: managerTok, expected: 403,
    body: { username: 'sneaky.staff', fullName: 'Sneaky', password: STAFF_PASS, role: 'admin', superAdmin: true },
  });
  await api(`/api/admin/admins/${staffManager.id}`, { method: 'PUT', token: managerTok, expected: 403, body: { superAdmin: true } });
  await api(`/api/admin/admins/${staffManager.id}`, { method: 'PUT', token: managerTok, expected: 403, body: { superPrivileges: { ...ALL_FALSE, overdraft: true } } });
  await api(`/api/admin/admins/${full.id}`, { method: 'PUT', token: managerTok, expected: 403, body: { password: 'TakeoverPassword123!', confirm: true } });
  await api(`/api/admin/admins/${full.id}`, { method: 'DELETE', token: managerTok, expected: 403, body: { confirm: true } });
  await api(`/api/admin/admins/${partial.id}`, { method: 'PUT', token: managerTok, expected: 403, body: { status: 'disabled' } });
  // A staff manager can manage ordinary staff, but never an account that holds Super Admin access (including their own)
  await api(`/api/admin/admins/${staffManager.id}`, { method: 'PUT', token: managerTok, expected: 403, body: { status: 'disabled' } });
  await api(`/api/admin/admins/${staffManager.id}`, { method: 'PUT', token: managerTok, expected: 403, body: { role: 'auditor' } });
  await api(`/api/admin/admins/${plain.id}`, { method: 'PUT', token: managerTok, body: { fullName: 'Plain Admin Renamed' } });

  // Staff records cannot be restored from a backup by anyone but the root
  const managerBackup = await api('/api/admin/backup', { token: managerTok, expected: 403 });
  assert.ok(managerBackup.error);

  /* ------------------------------------------------------------------ */
  /* 6. Root revokes / changes access; effect is immediate               */
  /* ------------------------------------------------------------------ */
  const fullTok2 = await login('full.admin', 'NewStaffPassword123!');
  await api('/api/admin/backup', { token: fullTok2 });
  await api(`/api/admin/admins/${full.id}`, { method: 'PUT', token: root, body: { superAdmin: false } });
  // An access change is session-sensitive: the stale console token is rejected outright.
  await api('/api/admin/me', { token: fullTok2, expected: 401 });
  const fullTok3 = await login('full.admin', 'NewStaffPassword123!');
  assert.equal((await api('/api/admin/me', { token: fullTok3 })).admin.isSuperAdmin, false, 'revocation applies to the next session');
  await api('/api/admin/backup', { token: fullTok3, expected: 403 });

  // Granting full access on an existing limited admin takes effect immediately, and so does removing it
  await api(`/api/admin/admins/${plain.id}`, { method: 'PUT', token: root, body: { superAdmin: true } });
  const plainTok2 = await login('plain.admin', STAFF_PASS);
  assert.equal((await api('/api/admin/me', { token: plainTok2 })).admin.isSuperAdmin, true);
  await api('/api/admin/backup', { token: plainTok2 });
  // The default (root) support contact stays with the environment root, even for a full delegate
  await api('/api/admin/settings', {
    method: 'PUT', token: plainTok2, expected: 403,
    body: { settings: { allowEnrollment: true, allowCustomerPasswordReset: true, rootSupportContact: { email: 'hijack@chase.test', phone: '1-800-555-0100' } } },
  });
  await api(`/api/admin/admins/${plain.id}`, { method: 'PUT', token: root, body: { superAdmin: false } });
  await api('/api/admin/me', { token: plainTok2, expected: 401 });
  const plainTok3 = await login('plain.admin', STAFF_PASS);
  await api('/api/admin/backup', { token: plainTok3, expected: 403 });

  // Re-saving the same access does not disturb the staff member's session
  await api(`/api/admin/admins/${partial.id}`, {
    method: 'PUT', token: root,
    body: { superPrivileges: { ...ALL_FALSE, allCustomers: true, overdraft: true } },
  });
  assert.equal((await api('/api/admin/me', { token: partialTok })).admin.superPrivileges.overdraft, true);

  // Changing the chosen powers signs the staff member out and applies on the next sign-in
  await api(`/api/admin/admins/${partial.id}`, { method: 'PUT', token: root, body: { superPrivileges: { ...ALL_FALSE, manageSettings: true } } });
  await api('/api/admin/me', { token: partialTok, expected: 401 });
  const partialTok2 = await login('partial.admin', STAFF_PASS);
  const partialAfter = (await api('/api/admin/admins', { token: root })).admins.find((a) => a.id === partial.id);
  assert.equal(partialAfter.superPrivileges.manageSettings, true);
  assert.equal(partialAfter.superPrivileges.overdraft, false);
  await api('/api/admin/settings', {
    method: 'PUT', token: partialTok2,
    body: { settings: { allowEnrollment: true, allowCustomerPasswordReset: true, supportPhone: '1-800-555-0199' } },
  });
  await api('/api/admin/settings', {
    method: 'PUT', token: partialTok2, expected: 403,
    body: { settings: { allowEnrollment: true, allowCustomerPasswordReset: true, rootSupportContact: { email: 'hijack@chase.test', phone: '1-800-555-0100' } } },
  });
  await api(`/api/admin/admins/${partial.id}`, { method: 'PUT', token: root, body: { role: 'auditor' } });
  const auditorRow = (await api('/api/admin/admins', { token: root })).admins.find((a) => a.id === partial.id);
  assert.equal(auditorRow.role, 'auditor');
  assert.equal(auditorRow.superAdmin, false);
  assert.deepEqual(auditorRow.superPrivileges, ALL_FALSE, 'auditors never keep Super Admin powers');
  await api('/api/admin/me', { token: partialTok2, expected: 401 });
  const auditorTok = await login('partial.admin', STAFF_PASS);
  assert.equal((await api('/api/admin/me', { token: auditorTok })).admin.isSuperAdmin, false);
  await api('/api/admin/settings', {
    method: 'PUT', token: auditorTok, expected: 403,
    body: { settings: { allowEnrollment: true, allowCustomerPasswordReset: true } },
  });

  // A staff manager cannot restore staff accounts from a backup, even with the backup privilege
  await api(`/api/admin/admins/${staffManager.id}`, { method: 'PUT', token: root, body: { superPrivileges: { ...ALL_FALSE, backupRestore: true } } });
  const managerTok2 = await login('staff.manager', STAFF_PASS);
  await api('/api/admin/backup', { token: managerTok2 });
  await api('/api/admin/backup', {
    method: 'POST', token: managerTok2, expected: 403,
    body: { ...backup, confirmText: 'RESTORE SIMULATOR BACKUP', restoreAdmins: true },
  });

  /* ------------------------------------------------------------------ */
  /* 7. Audit trail records every access change and stays verifiable     */
  /* ------------------------------------------------------------------ */
  const audit = await api('/api/admin/audit?limit=5000', { token: root });
  assert.equal(audit.integrity.valid, true, 'SHA-256 chain intact after delegation changes');
  const grantEvents = audit.audit.filter((e) => e.action === 'Changed staff Super Administrator access' || e.action === 'Granted staff Super Administrator access');
  assert.ok(grantEvents.length >= 5, 'every Super Admin access change is audited');
  assert.ok(grantEvents.some((e) => /with full Super Administrator access/.test(e.summary || '')), 'grants at creation are audited');
  assert.ok(grantEvents.some((e) => /granted full Super Administrator access/.test(e.summary || '')), 'grants on update are audited');
  assert.ok(grantEvents.some((e) => /removed full Super Administrator access/.test(e.summary || '')));
  assert.ok(audit.audit.some((e) => e.action === 'Blocked unauthorized super administrator access change' && e.outcome === 'blocked'));
  assert.ok(audit.audit.some((e) => e.action === 'Blocked unauthorized super administrator grant' && e.outcome === 'blocked'));
  assert.ok(audit.audit.some((e) => e.action === 'Blocked staff restore from backup' && e.outcome === 'blocked'));

  console.log('Super Administrator delegation (full access, granular powers, escalation guards, audit) passed!');
} finally {
  try {
    server.kill('SIGTERM');
  } catch {
    /* ignore */
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
