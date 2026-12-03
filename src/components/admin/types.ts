/* -------------------------------------------------------------------------- */
/* Chase Admin Simulator — shared types & proxy-safe API client               */
/* -------------------------------------------------------------------------- */
import type { Transaction, User } from '../../banking/store';

export type AdminTab =
  | 'overview'
  | 'users'
  | 'accounts'
  | 'transactions'
  | 'operations'
  | 'wealth'
  | 'messages'
  | 'audit'
  | 'settings';

export type CashflowRange = '7d' | '30d' | '12w';

export interface AdminPermissions {
  createUsers: boolean;
  generateActivity: boolean;
  sendMessages: boolean;
}

export interface AdminCapabilities {
  manageAccounts: boolean;
  editLedger: boolean;
  impersonateUsers: boolean;
  manageCustomerAccess: boolean;
  manageDisputes: boolean;
  publishNotices: boolean;
}

export const DEFAULT_ADMIN_PERMISSIONS: AdminPermissions = {
  createUsers: true,
  generateActivity: true,
  sendMessages: true,
};

export const DEFAULT_ADMIN_CAPABILITIES: AdminCapabilities = {
  manageAccounts: true,
  editLedger: true,
  impersonateUsers: true,
  manageCustomerAccess: true,
  manageDisputes: true,
  publishNotices: true,
};

/* ------------------------------------------------------------------------- */
/* Delegated Super Administrator access                                       */
/* ------------------------------------------------------------------------- */

/** Individual Super Administrator powers the environment root can hand to a staff account. */
export interface AdminSuperPrivileges {
  allCustomers: boolean;
  manageStaff: boolean;
  promoteCustomers: boolean;
  assignOwners: boolean;
  overdraft: boolean;
  manageSettings: boolean;
  backupRestore: boolean;
  batchEngines: boolean;
  fullAudit: boolean;
}

export const DEFAULT_ADMIN_SUPER_PRIVILEGES: AdminSuperPrivileges = {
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

export const SUPER_PRIVILEGE_LABELS: {
  key: keyof AdminSuperPrivileges;
  label: string;
  detail: string;
}[] = [
  {
    key: 'allCustomers',
    label: 'All customers (global scope)',
    detail: 'See and manage every customer, ledger entry and conversation — not only assigned customers.',
  },
  {
    key: 'manageStaff',
    label: 'Staff accounts',
    detail: 'Create, edit, disable, delete and link staff accounts, and reassign their customers.',
  },
  {
    key: 'promoteCustomers',
    label: 'Promote customers to staff',
    detail: 'Turn an existing customer profile into a linked administrator or auditor.',
  },
  {
    key: 'assignOwners',
    label: 'Customer ownership',
    detail: 'Assign or reassign which staff member owns each customer.',
  },
  {
    key: 'overdraft',
    label: 'Overdraft & unlimited amounts',
    detail: 'Overdraft deposit accounts and post balances, transactions, transfers and schedules without dollar ceilings.',
  },
  {
    key: 'manageSettings',
    label: 'Platform settings',
    detail: 'Change enrollment, password-recovery and support-number settings for the whole system.',
  },
  {
    key: 'backupRestore',
    label: 'Backup, restore & reset',
    detail: 'Export or restore backups and reset the simulator environment.',
  },
  {
    key: 'batchEngines',
    label: 'Batch engines',
    detail: 'Run scheduled-payment processing and the month-end statement close.',
  },
  {
    key: 'fullAudit',
    label: 'Full audit trail & telemetry',
    detail: 'See every audit entry with tamper-evidence verification, plus live system telemetry.',
  },
];

/** Resolved Super Administrator access for the signed-in operator. */
export interface SuperAccess {
  /** True only for the environment-configured root identity. */
  isRoot: boolean;
  /** Full Super Administrator access (root, or a staff account the root elevated). */
  full: boolean;
  /** Effective privileges — every flag is true when `full` is set. */
  privileges: AdminSuperPrivileges;
}

export const NO_SUPER_ACCESS: SuperAccess = {
  isRoot: false,
  full: false,
  privileges: DEFAULT_ADMIN_SUPER_PRIVILEGES,
};

export function hasSuperPrivilege(
  access: SuperAccess | null | undefined,
  key: keyof AdminSuperPrivileges
): boolean {
  if (!access) return false;
  return access.full || access.privileges?.[key] === true;
}

export function resolveSuperAccess(
  admin:
    | {
        isSuperAdmin?: boolean;
        isRoot?: boolean;
        superPrivileges?: Partial<AdminSuperPrivileges> | null;
      }
    | null
    | undefined
): SuperAccess {
  if (!admin) return NO_SUPER_ACCESS;
  const full = admin.isSuperAdmin === true;
  return {
    isRoot: admin.isRoot === true,
    full,
    privileges: full
      ? SUPER_PRIVILEGE_LABELS.reduce(
          (acc, item) => ({ ...acc, [item.key]: true }),
          {} as AdminSuperPrivileges
        )
      : { ...DEFAULT_ADMIN_SUPER_PRIVILEGES, ...(admin.superPrivileges || {}) },
  };
}

export function countSuperPrivileges(
  privileges: Partial<AdminSuperPrivileges> | null | undefined
): number {
  return SUPER_PRIVILEGE_LABELS.filter((item) => privileges?.[item.key] === true).length;
}

export interface AdminUserRow {
  id: string;
  username: string;
  fullName: string;
  email: string;
  status: 'active' | 'suspended';
  ownerAdminId?: string | null;
  linkedAdminId?: string | null;
  linkedAdminRole?: 'admin' | 'auditor' | null;
  linkedAdminStatus?: 'active' | 'disabled' | null;
  creditScore?: number;
  createdAt: string;
  accountCount: number;
  transactionCount?: number;
  depositBalance: number;
  retirementBalance?: number;
  cardBalance: number;
  loanBalance?: number;
}

export interface AdminMetrics {
  users: number;
  suspendedUsers: number;
  accounts: number;
  deposits: number;
  retirementBalances?: number;
  cardBalances: number;
  loanBalances?: number;
  scheduledPayments: number;
  openDisputes?: number;
  transactions: number;
}

export type AuditCategory =
  | 'auth'
  | 'security'
  | 'money'
  | 'accounts'
  | 'customers'
  | 'staff'
  | 'support'
  | 'system';

export type AuditOutcome = 'success' | 'failed' | 'blocked' | 'warning';
export type AuditSeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';
export type AuditActorType = 'super_admin' | 'admin' | 'auditor' | 'customer' | 'anonymous' | 'system';

export interface AuditEntry {
  id: string;
  seq?: number | null;
  actor: string;
  actorType?: AuditActorType;
  action: string;
  summary?: string;
  reason?: string | null;
  category?: AuditCategory;
  outcome?: AuditOutcome;
  severity?: AuditSeverity;
  target?: { type?: string; id?: string; label?: string } | null;
  ip?: string | null;
  userAgent?: string | null;
  path?: string | null;
  method?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  prevHash?: string | null;
  entryHash?: string | null;
  chained?: boolean;
  tampered?: boolean;
}

export interface AuditIntegrity {
  valid: boolean;
  status: 'verified' | 'tampered' | 'legacy_only';
  totalEntries: number;
  chainedCount: number;
  legacyCount: number;
  tamperedIds: string[];
  lastSeq: number;
  lastHash: string | null;
  chainStartedAt: string | null;
}

export interface AuditStats {
  total: number;
  last24h: number;
  failedCount: number;
  blockedCount: number;
  authEvents: number;
  moneyEvents: number;
  securityAlerts: number;
  customerEvents: number;
  adminEvents: number;
}

export interface AdminAccountRow {
  id: string;
  username: string;
  fullName: string;
  role: 'admin' | 'auditor';
  status: 'active' | 'disabled';
  createdAt?: string;
  protected?: boolean;
  linkedUserId?: string;
  linkedCustomer?: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    status: 'active' | 'suspended';
  } | null;
  lockMessage?: string;
  supportContact?: { email: string; phone: string };
  permissions?: AdminPermissions;
  capabilities?: AdminCapabilities;
  /** Full Super Administrator access granted by the root. */
  superAdmin?: boolean;
  /** Individual Super Administrator powers granted by the root. */
  superPrivileges?: AdminSuperPrivileges;
  customerCount?: number;
  unreadCount?: number;
  lastActivity?: string | null;
  away?: boolean;
  coverageAdminId?: string | null;
}

export interface LinkedCheckingAccount {
  id: string;
  name: string;
  mask: string;
  type: string;
  balance: number;
  locked?: boolean;
}

export interface GlobalTransaction extends Transaction {
  userId: string;
  username: string;
  fullName: string;
  accountId: string;
  accountName: string;
  accountType: string;
}

export interface GlobalDispute {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  transactionId: string;
  accountId: string;
  accountName?: string;
  description: string;
  amount: number;
  reason: string;
  status: 'open' | 'resolved' | 'denied';
  createdAt: string;
  refundAt?: string;
}

export interface OverviewAnalytics {
  range: CashflowRange;
  cashflow: { label: string; inflow: number; outflow: number }[];
  accountMix: { type: string; label: string; count: number; balance: number; totalBalance?: number }[];
  categorySpend: { category: string; amount: number; count: number }[];
  categories?: { category: string; total: number; count: number }[];
  credit?: {
    totalCreditBalance: number;
    totalCreditLimit: number;
    utilizationPct: number;
  };
  monthlyInflow: number;
  monthlyOutflow: number;
  monthlyTarget: number;
  disputes: GlobalDispute[];
  unreadMessagesCount?: number;
  system?: {
    storageBackend?: string;
    nodeVersion: string;
    platform: string;
    uptimeSeconds: number;
    rssMb: number;
    heapUsedMb: number;
    memoryMb?: { rss: number; heapUsed: number; heapTotal: number };
    activeCustomerSessions: number;
    activeUserSessions?: number;
    activeAdminSessions: number;
    revokedSessionCount?: number;
    auditCount: number;
    dbSizeBytes: number;
    db?: { path: string; sizeBytes: number; mtimeMs: number };
  };
}

export interface SimulatorSettings {
  allowEnrollment: boolean;
  allowCustomerPasswordReset: boolean;
  rootSupportContact?: { email: string; phone: string };
  /** System-wide support number shown across the app (super admin editable only). */
  supportPhone?: string;
  supportTdd?: string;
}

export class AdminApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
  }
}

export async function adminFetch<T>(
  path: string,
  init: RequestInit = {},
  authToken = ''
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: 'no-store',
    credentials: init.credentials || 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(authToken
        ? {
            Authorization: `Bearer ${authToken}`,
            'X-Chase-Admin-Token': authToken,
          }
        : {}),
      ...((init.headers as Record<string, string> | undefined) || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new AdminApiError(
      data.error || `Request failed (${response.status}).`,
      response.status
    );
  }
  return data as T;
}

export function inputDate(daysAgo = 0): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

export type { User };
