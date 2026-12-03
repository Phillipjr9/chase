/**
 * Backup staff-record redaction tests.
 *
 * Staff administrator records carry password hashes and Super Administrator access, so only the
 * environment root may export or restore them. Every other caller receives a customers-only file:
 * no staff records, and the shared password of each linked staff profile is withheld (that hash is
 * also the staff member's administrator hash). Restoring a customers-only file can never touch the
 * staff table, and a withheld password is preserved rather than invented.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.TEST_PORT || 3125);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT_USER = 'root@chase.test';
const ROOT_PASS = 'RootPassword123!';
const STAFF_PASS = 'StaffPassword123!';
const CUSTOMER_PASS = 'CustomerPass123!';
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chase-redaction-test-'));
const dbFile = path.join(tempDir, 'db.json');

const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    CHASE_DB_PATH: dbFile,
    CHASE_ADMIN_USERNAME: ROOT_USER,
    CHASE_ADMIN_PASSWORD: ROOT_PASS,
    ADMIN_SESSION_SECRET: 'redaction-test-secret-0123456789',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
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

try {
  await waitForHealth();
  const root = await login(ROOT_USER, ROOT_PASS);

  const customer = (await api('/api/admin/users', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'jane.doe', fullName: 'Jane Doe', email: 'jane@example.test', password: CUSTOMER_PASS },
  })).user;
  await api(`/api/admin/users/${customer.id}/accounts`, {
    method: 'POST', token: root, expected: 201,
    body: { type: 'checking', name: 'Checking', balance: 500 },
  });

  // A staff account with a linked personal profile, and a full delegate who will export a backup.
  const linkedStaff = (await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'linked.staff', fullName: 'Linked Staff', password: STAFF_PASS, role: 'admin', createCustomerProfile: true, email: 'linked.staff@example.test' },
  })).admin;
  const delegate = (await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'deleg.ate', fullName: 'Delegate', password: STAFF_PASS, role: 'admin', superAdmin: true },
  })).admin;
  const delegateTok = await login('deleg.ate', STAFF_PASS);

  /* 1. Delegate export: customers only, no staff secrets. */
  const delegateBackup = await api('/api/admin/backup', { token: delegateTok });
  assert.equal(delegateBackup.format, 'chase-simulator-backup-v1');
  assert.equal(delegateBackup.staffIncluded, false, 'delegate export is marked customers-only');
  assert.deepEqual(delegateBackup.adminAccounts, [], 'delegate export contains no staff records');
  const linkedProfile = delegateBackup.users.find((u) => u.id === linkedStaff.linkedUserId);
  assert.equal(linkedProfile.passwordHash, null, 'linked staff password is withheld');
  assert.ok(delegateBackup.users.find((u) => u.id === customer.id).passwordHash.includes(':'), 'ordinary customers keep their credentials');

  /* 2. Root export still carries everything. */
  const rootBackup = await api('/api/admin/backup', { token: root });
  assert.equal(rootBackup.staffIncluded, true);
  assert.ok(rootBackup.adminAccounts.some((a) => a.id === linkedStaff.id), 'root export contains staff records');
  assert.ok(rootBackup.users.find((u) => u.id === linkedStaff.linkedUserId).passwordHash.includes(':'));

  /* 3. A customers-only file can never restore staff — not even by the root — so it cannot wipe the staff table. */
  await api('/api/admin/backup', {
    method: 'POST', token: delegateTok, expected: 403,
    body: { ...delegateBackup, confirmText: 'RESTORE SIMULATOR BACKUP', restoreAdmins: true },
  });
  await api('/api/admin/backup', {
    method: 'POST', token: root, expected: 409,
    body: { ...delegateBackup, confirmText: 'RESTORE SIMULATOR BACKUP', restoreAdmins: true },
  });
  assert.ok((await api('/api/admin/admins', { token: root })).admins.some((a) => a.id === linkedStaff.id), 'staff table untouched');

  /* 4. A withheld password is preserved on restore, never invented. */
  const redacted = {
    ...delegateBackup,
    users: delegateBackup.users.map((u) => ({ ...u, passwordHash: null, fullName: `${u.fullName} Restored` })),
  };
  // Linked staff still exist, so a users-only restore is refused up front.
  await api('/api/admin/backup', {
    method: 'POST', token: root, expected: 409,
    body: { ...redacted, confirmText: 'RESTORE SIMULATOR BACKUP' },
  });
  await api(`/api/admin/admins/${linkedStaff.id}`, { method: 'DELETE', token: root, body: { confirm: true } });
  const restored = await api('/api/admin/backup', {
    method: 'POST', token: delegateTok,
    body: { ...redacted, confirmText: 'RESTORE SIMULATOR BACKUP' },
  });
  assert.equal(restored.usersRestored, 2);
  assert.equal((await api('/api/admin/users', { token: root })).users.find((u) => u.id === customer.id).fullName, 'Jane Doe Restored');
  assert.ok((await api('/api/auth/login', { method: 'POST', body: { username: 'jane.doe', password: CUSTOMER_PASS } })).token, 'original customer password still works');
  await api('/api/auth/login', { method: 'POST', expected: 401, body: { username: 'jane.doe', password: 'anything-else' } });

  /* 5. A withheld password for a profile that no longer exists is refused rather than guessed. */
  const withGhost = {
    ...delegateBackup,
    users: [
      ...delegateBackup.users.map((u) => ({ ...u, passwordHash: null })),
      { id: 'ghost-id', username: 'ghost.user', fullName: 'Ghost', email: 'ghost@example.test', passwordHash: null, status: 'active', accounts: [] },
    ],
  };
  await api('/api/admin/backup', {
    method: 'POST', token: delegateTok, expected: 409,
    body: { ...withGhost, confirmText: 'RESTORE SIMULATOR BACKUP' },
  });

  console.log('Backup staff-record redaction (root-only staff export, customers-only restore) passed!');
} finally {
  try {
    server.kill('SIGTERM');
  } catch {
    /* ignore */
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
