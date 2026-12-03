/**
 * Promoted-admin 1-on-1 messenger + silent Super Administrator oversight.
 *
 * - A staff admin can set the support number their customers see.
 * - Customer and assigned admin chat 1-on-1.
 * - The environment root can read that chat, but opening it (or even stepping in)
 *   must not clear the assigned admin's unread badge, and the wire never carries a
 *   "monitored" flag the assigned admin or customer could notice.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.TEST_PORT || 3126);
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT_USER = 'root@chase.test';
const ROOT_PASS = 'RootPassword123!';
const STAFF_PASS = 'StaffPassword123!';
const CUSTOMER_PASS = 'CustomerPass123!';
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chase-messenger-test-'));
const dbFile = path.join(tempDir, 'db.json');

const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    CHASE_DB_PATH: dbFile,
    CHASE_ADMIN_USERNAME: ROOT_USER,
    CHASE_ADMIN_PASSWORD: ROOT_PASS,
    ADMIN_SESSION_SECRET: 'messenger-test-secret-0123456789',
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

const noMonitor = (value) => {
  if (Array.isArray(value)) return value.forEach(noMonitor);
  if (value && typeof value === 'object') {
    assert.equal(Object.prototype.hasOwnProperty.call(value, 'readByMonitor'), false, 'readByMonitor must never appear on the wire');
    for (const v of Object.values(value)) noMonitor(v);
  }
};

try {
  await waitForHealth();
  const root = (await api('/api/admin/login', { method: 'POST', body: { username: ROOT_USER, password: ROOT_PASS } })).token;

  const staff = (await api('/api/admin/admins', {
    method: 'POST', token: root, expected: 201,
    body: { username: 'desk.admin', fullName: 'Desk Admin', password: STAFF_PASS, role: 'admin', createCustomerProfile: true, email: 'desk.admin@example.test' },
  })).admin;
  const staffTok = (await api('/api/admin/login', { method: 'POST', body: { username: 'desk.admin', password: STAFF_PASS } })).token;

  const customer = (await api('/api/admin/users', {
    method: 'POST', token: staffTok, expected: 201,
    body: { username: 'pat.customer', fullName: 'Pat Customer', email: 'pat@example.test', password: CUSTOMER_PASS },
  })).user;

  /* 1. Promoted / limited admin sets the number their customers see. */
  const saved = await api('/api/admin/me/support-contact', {
    method: 'PUT', token: staffTok,
    body: { email: 'desk@example.test', phone: '+1 (305) 555-0144' },
  });
  assert.deepEqual(saved.supportContact, { email: 'desk@example.test', phone: '+1 (305) 555-0144' });

  const custTok = (await api('/api/auth/login', { method: 'POST', body: { username: 'pat.customer', password: CUSTOMER_PASS } })).token;
  const inbox = await api('/api/messages', { token: custTok });
  assert.deepEqual(inbox.supportContact, { email: 'desk@example.test', phone: '+1 (305) 555-0144' });
  noMonitor(inbox);

  /* 2. 1-on-1 chat. */
  await api(`/api/admin/users/${customer.id}/messages`, {
    method: 'POST', token: staffTok, expected: 201,
    body: { body: 'Hi Pat — I am your advisor.' },
  });
  await api('/api/messages', { method: 'POST', token: custTok, expected: 201, body: { body: 'Thanks, I have a question.' } });

  const staffThreads = (await api('/api/admin/messages', { token: staffTok })).threads;
  const staffThread = staffThreads.find((t) => t.userId === customer.id);
  assert.equal(staffThread.unreadForAdmin, 1, 'assigned admin sees the customer reply as unread');
  assert.equal(staffThread.messages[0].body, 'Thanks, I have a question.');
  noMonitor(staffThreads);

  /* 3. Super admin can see the same chat, silently. */
  const rootThreads = (await api('/api/admin/messages', { token: root })).threads;
  const rootThread = rootThreads.find((t) => t.userId === customer.id);
  assert.ok(rootThread, 'root sees the staff member’s 1-on-1');
  assert.equal(rootThread.unreadForAdmin, 1);
  assert.equal(rootThread.ownerName, 'Desk Admin');
  noMonitor(rootThreads);

  await api(`/api/admin/users/${customer.id}/messages/read`, { method: 'POST', token: root });
  const staffAfterSilentRead = (await api('/api/admin/messages', { token: staffTok })).threads.find((t) => t.userId === customer.id);
  assert.equal(staffAfterSilentRead.unreadForAdmin, 1, 'root opening the chat does not clear the assigned admin’s unread');
  const rootAfterSilentRead = (await api('/api/admin/messages', { token: root })).threads.find((t) => t.userId === customer.id);
  assert.equal(rootAfterSilentRead.unreadForAdmin, 0, 'root’s own unread is cleared');
  noMonitor(staffAfterSilentRead);
  noMonitor(rootAfterSilentRead);

  /* Customer ticks only follow the assigned admin, not silent oversight. */
  const custAfterSilent = await api('/api/messages', { token: custTok });
  const lastCustomerMsg = custAfterSilent.messages.find((m) => m.body === 'Thanks, I have a question.');
  assert.equal(lastCustomerMsg.readByAdmin, false, 'customer does not see a read receipt from silent oversight');
  noMonitor(custAfterSilent);

  /* Super admin stepping in still must not wipe the assigned admin’s unread. */
  await api(`/api/admin/users/${customer.id}/messages`, {
    method: 'POST', token: root, expected: 201,
    body: { body: 'Adding a note from operations.' },
  });
  const staffAfterRootSend = (await api('/api/admin/messages', { token: staffTok })).threads.find((t) => t.userId === customer.id);
  assert.equal(staffAfterRootSend.unreadForAdmin, 1, 'root reply does not clear the assigned admin’s unread');
  assert.ok(staffAfterRootSend.messages.some((m) => m.body === 'Adding a note from operations.'));

  /* 4. Assigned admin reading does clear their badge, and the customer then sees the tick. */
  await api(`/api/admin/users/${customer.id}/messages/read`, { method: 'POST', token: staffTok });
  assert.equal((await api('/api/admin/messages', { token: staffTok })).threads.find((t) => t.userId === customer.id).unreadForAdmin, 0);
  const custAfterOwnerRead = await api('/api/messages', { token: custTok });
  assert.equal(custAfterOwnerRead.messages.find((m) => m.body === 'Thanks, I have a question.').readByAdmin, true);
  noMonitor(custAfterOwnerRead);

  /* 5. Staff cannot edit another staff member’s support contact through the staff API. */
  await api(`/api/admin/admins/${staff.id}`, {
    method: 'PUT', token: staffTok, expected: 403,
    body: { supportContact: { email: 'hijack@example.test', phone: '+1 (555) 000-0000' } },
  });

  /* 6. A limited admin with assignOwners still owns customers they create (even if the
   * form sends ownerAdminId: null) and can chat with them. Super Admin can also see it. */
  const noPriv = {
    allCustomers: false, manageStaff: false, promoteCustomers: false, assignOwners: true,
    overdraft: false, manageSettings: false, backupRestore: false, batchEngines: false, fullAudit: false,
  };
  await api(`/api/admin/admins/${staff.id}`, { method: 'PUT', token: root, body: { superPrivileges: noPriv } });
  const staffTok2 = (await api('/api/admin/login', { method: 'POST', body: { username: 'desk.admin', password: STAFF_PASS } })).token;
  const owned = (await api('/api/admin/users', {
    method: 'POST', token: staffTok2, expected: 201,
    body: { username: 'owned.pat', fullName: 'Owned Pat', email: 'owned.pat@example.test', password: CUSTOMER_PASS, ownerAdminId: null },
  })).user;
  const asRoot = (await api('/api/admin/users', { token: root })).users.find((u) => u.id === owned.id);
  assert.equal(asRoot.ownerAdminId, staff.id, 'creating staff keeps the customer when ownerAdminId is omitted/null');
  await api(`/api/admin/users/${owned.id}/messages`, {
    method: 'POST', token: staffTok2, expected: 201,
    body: { body: 'Welcome — I opened this account for you.' },
  });
  const staffInbox = (await api('/api/admin/messages', { token: staffTok2 })).threads.find((t) => t.userId === owned.id);
  assert.ok(staffInbox, 'limited admin sees the chat for a customer they created');
  assert.ok(staffInbox.messages.some((m) => m.body.includes('Welcome')));
  const rootSeesOwned = (await api('/api/admin/messages', { token: root })).threads.find((t) => t.userId === owned.id);
  assert.ok(rootSeesOwned, 'super admin can still see that same chat');

  /* 7. Same username: customer dashboard talks to Support, /admin talks as Support.
   * Super Admin sees that chat listed as the staff member talking to their own profile. */
  assert.ok(staff.linkedUserId, 'limited admin has a personal customer profile');
  const selfCustTok = (await api('/api/auth/login', { method: 'POST', body: { username: 'desk.admin', password: STAFF_PASS } })).token;
  const selfInbox = await api('/api/messages', { token: selfCustTok });
  assert.deepEqual(selfInbox.supportContact, { email: 'desk@example.test', phone: '+1 (305) 555-0144' });
  noMonitor(selfInbox);
  await api('/api/messages', { method: 'POST', token: selfCustTok, expected: 201, body: { body: 'Hello from my customer dashboard.' } });

  const selfDeskTok = (await api('/api/admin/login', { method: 'POST', body: { username: 'desk.admin', password: STAFF_PASS } })).token;
  const selfThread = (await api('/api/admin/messages', { token: selfDeskTok })).threads.find((t) => t.userId === staff.linkedUserId);
  assert.ok(selfThread, 'limited admin sees their own user profile in Messages');
  assert.equal(selfThread.ownProfile, true);
  assert.equal(selfThread.fullName, 'Desk Admin');
  assert.equal(selfThread.unreadForAdmin, 1);
  assert.ok(selfThread.messages.some((m) => m.body === 'Hello from my customer dashboard.'));
  noMonitor(selfThread);

  const rootSelf = (await api('/api/admin/messages', { token: root })).threads.find((t) => t.userId === staff.linkedUserId);
  assert.ok(rootSelf, 'super admin sees the staff member chatting with their user profile');
  assert.equal(rootSelf.ownProfile, true);
  assert.equal(rootSelf.linkedAdminName, 'Desk Admin');
  assert.equal(rootSelf.ownerName, 'Desk Admin');
  assert.equal(rootSelf.unreadForAdmin, 1);
  noMonitor(rootSelf);
  await api(`/api/admin/users/${staff.linkedUserId}/messages/read`, { method: 'POST', token: root });
  assert.equal((await api('/api/admin/messages', { token: selfDeskTok })).threads.find((t) => t.userId === staff.linkedUserId).unreadForAdmin, 1, 'root opening the self-chat does not clear the staff unread');
  assert.equal((await api('/api/admin/messages', { token: root })).threads.find((t) => t.userId === staff.linkedUserId).unreadForAdmin, 0);

  await api(`/api/admin/users/${staff.linkedUserId}/messages`, {
    method: 'POST', token: selfDeskTok, expected: 201,
    body: { body: 'Hello from my admin desk.' },
  });
  const selfAfterReply = await api('/api/messages', { token: selfCustTok });
  assert.ok(selfAfterReply.messages.some((m) => m.body === 'Hello from my admin desk.'));
  noMonitor(selfAfterReply);

  console.log('Support messenger (1-on-1 chat, own support number, silent Super Admin oversight) passed!');
} finally {
  try { server.kill('SIGTERM'); } catch { /* ignore */ }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
