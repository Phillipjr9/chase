/* -------------------------------------------------------------------------- */
/* Chase Online — Banking Administration & Simulator Console (/admin)         */
/* Matches the authentic Chase Online user pages (utility strip, #081427      */
/* dark navy header with ChaseLogo, global search drawer, alerts bell,        */
/* horizontal underlined nav tabs, and <Footer variant="dashboard" />)        */
/* while providing full administrative control over every customer feature.   */
/* -------------------------------------------------------------------------- */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  Bell,
  Building2,
  Check,
  Eye,
  KeyRound,
  LockKeyhole,
  Mail,
  Menu,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import {
  adoptSessionToken,
  loadPublicConfig,
  readAdminToken,
  writeAdminToken,
  type AccountType,
  type SecureMessageCategory,
  type User,
} from '../banking/store';
import { ChaseLogo } from './ChaseLogo';
import { Footer } from './Footer';
import { Header } from './Header';
import { Spinner } from './Loading';
import { AccountPatchPayload, AccountsTab, LedgerTab } from './admin/AccountsLedgerTab';
import { AdminMessageThread, MessagesSupportTab } from './admin/MessagesSupportTab';
import { AuditTrailTab } from './admin/AuditTrailTab';
import { OperationsTab, SettingsTab } from './admin/OperationsSettingsTab';
import { DeskOverview, OverviewTab } from './admin/OverviewTab';
import { UsersTab } from './admin/UsersTab';
import { WealthCreditTab } from './admin/WealthCreditTab';
import {
  AdminAccountRow,
  AdminApiError,
  AdminCapabilities,
  AdminMetrics,
  AdminPermissions,
  AdminSuperPrivileges,
  AdminTab,
  AdminUserRow,
  AuditEntry,
  AuditIntegrity,
  AuditStats,
  CashflowRange,
  DEFAULT_ADMIN_CAPABILITIES,
  DEFAULT_ADMIN_PERMISSIONS,
  GlobalTransaction,
  LinkedCheckingAccount,
  NO_SUPER_ACCESS,
  OverviewAnalytics,
  SimulatorSettings,
  SuperAccess,
  adminFetch,
  countSuperPrivileges,
  hasSuperPrivilege,
  inputDate,
  resolveSuperAccess,
} from './admin/types';
import {
  Avatar,
  Badge,
  Btn,
  Checkbox,
  Modal,
  SelectInput,
  TextInput,
  ToastStack,
  fmtMoneyFull,
  pushToast,
} from './admin/ui';
import type { SegmentKey } from '../data/chaseData';
import { showDesktopNotification, takeNewMessageIds } from '../utils/webNotify';

/* Authentic Chase Online colors sampled from secure.chase.com (same as BankingDashboard) */
const NAVY = '#081427';
const BTN_BLUE = '#1A4488';
const BTN_BLUE_HOVER = '#143669';
const INK = '#131313';
const MUTED = '#5C5C5C';
const LINE = '#E4E6E8';

/* The JSON record studio is pretty-printed for normal records, but a customer
 * with a large backfilled ledger (tens of thousands of rows) is stringified
 * compactly so opening or regenerating history cannot wedge the console. */
const countUserTransactions = (user: User) =>
  (user.accounts || []).reduce((sum, account) => sum + (account.transactions?.length || 0), 0);
const stringifyUserJson = (user: User) =>
  JSON.stringify(user, null, countUserTransactions(user) > 1500 ? 0 : 2);

export const AdminPage: React.FC<{
  initialToken?: string;
  initialAdmin?: {
    username: string;
    label: string;
    role?: 'admin' | 'auditor';
    isSuperAdmin?: boolean;
    isRoot?: boolean;
    superPrivileges?: AdminSuperPrivileges;
    linkedUserId?: string | null;
  } | null;
  onTokenChange?: (token: string) => void;
  onExit: () => void;
  onImpersonate: (user: User, token: string) => void;
  onSwitchToCustomer?: (user: User, token: string) => void;
  onAccessRevoked?: () => void | Promise<void>;
}> = ({ initialToken = '', initialAdmin = null, onTokenChange, onExit, onImpersonate, onSwitchToCustomer, onAccessRevoked }) => {
  const [token, setToken] = useState<string>(() => initialToken || readAdminToken());
  const [authenticated, setAuthenticated] = useState<boolean>(() =>
    Boolean((initialToken || readAdminToken()) && initialAdmin)
  );

  // Admin identity & staff
  const [adminName, setAdminName] = useState(initialAdmin?.label || 'Chase administrator');
  const [currentAdminRole, setCurrentAdminRole] = useState<'admin' | 'auditor'>(
    initialAdmin?.role || 'admin'
  );
  const [currentAdminUsername, setCurrentAdminUsername] = useState(initialAdmin?.username || '');
  // Resolved Super Administrator access: environment root, full delegate, or chosen privileges.
  const [superAccess, setSuperAccess] = useState<SuperAccess>(() => resolveSuperAccess(initialAdmin));
  const [linkedUserId, setLinkedUserId] = useState<string | null>(initialAdmin?.linkedUserId || null);
  const [linkedCheckingAccounts, setLinkedCheckingAccounts] = useState<LinkedCheckingAccount[]>([]);
  const [permissions, setPermissions] = useState<AdminPermissions>(DEFAULT_ADMIN_PERMISSIONS);
  const [capabilities, setCapabilities] = useState<AdminCapabilities>(DEFAULT_ADMIN_CAPABILITIES);
  const [adminAccounts, setAdminAccounts] = useState<AdminAccountRow[]>([]);
  const [ownerFilter, setOwnerFilter] = useState<string>('all');

  // Header Change Own Password Modal (reachable for all non-root staff including limited admins & auditors)
  const [headerOwnPwdOpen, setHeaderOwnPwdOpen] = useState(false);
  const [headerCurPwd, setHeaderCurPwd] = useState('');
  const [headerNextPwd, setHeaderNextPwd] = useState('');

  // Header Support Contact Modal (for limited admins to update their own support email & phone)
  const [ownSupportContact, setOwnSupportContact] = useState<{ email: string; phone: string }>({
    email: '',
    phone: '',
  });
  const [headerSupportOpen, setHeaderSupportOpen] = useState(false);
  const [headerSupportEmail, setHeaderSupportEmail] = useState('');
  const [headerSupportPhone, setHeaderSupportPhone] = useState('');
  const [ownAway, setOwnAway] = useState(false);
  const [ownCoverageAdminId, setOwnCoverageAdminId] = useState<string | null>(null);
  const [coverageOptions, setCoverageOptions] = useState<{ id: string; fullName: string; username: string }[]>([]);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickSearchQuery, setQuickSearchQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Public header state (for unauthenticated sign-in view)
  const [publicSegment, setPublicSegment] = useState<SegmentKey>('personal');
  const [spanishMode, setSpanishMode] = useState(false);

  // Sign-in form
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Chase Online shell state (matching BankingDashboard.tsx)
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alertsRead, setAlertsRead] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const selectedUserIdRef = useRef<string | null>(null);
  const openChatRef = useRef<(userId: string) => void>(() => {});
  const seenSupportMessageIds = useRef<Set<string> | null>(null);

  // Bumped to scroll the Customers tab straight to the Ledger History Generator
  const [historyFocusSignal, setHistoryFocusSignal] = useState(0);

  // Quick Global Balance Adjustment modal (accessible from sub-bar on any tab)
  const [quickAdjustOpen, setQuickAdjustOpen] = useState(false);
  const [quickAcctId, setQuickAcctId] = useState('');
  const [quickDir, setQuickDir] = useState<'credit' | 'debit' | 'overdraft-set'>('credit');
  const [quickAmt, setQuickAmt] = useState('1000');
  const [quickMemo, setQuickMemo] = useState('Direct Deposit — Payroll Credit');
  const [quickRecordTx, setQuickRecordTx] = useState(true);

  // Simulator datasets
  const [range, setRange] = useState<CashflowRange>('12w');
  const [metrics, setMetrics] = useState<AdminMetrics | null>(null);
  const [analytics, setAnalytics] = useState<OverviewAnalytics | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [auditIntegrity, setAuditIntegrity] = useState<AuditIntegrity | null>(null);
  const [auditStats, setAuditStats] = useState<AuditStats | null>(null);
  const [globalTransactions, setGlobalTransactions] = useState<GlobalTransaction[]>([]);
  const [messageThreads, setMessageThreads] = useState<AdminMessageThread[]>([]);
  const [simulatorSettings, setSimulatorSettings] = useState<SimulatorSettings>({
    allowEnrollment: true,
    allowCustomerPasswordReset: true,
    supportPhone: '',
    supportTdd: '',
  });

  // Active selected customer for deep inspection across all customer tabs
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [userJson, setUserJson] = useState('');
  const [busy, setBusy] = useState(false);

  const isReadOnly = currentAdminRole === 'auditor';
  const t = (en: string, es: string) => (spanishMode ? es : en);

  /* Super Administrator access: the environment root, a staff account the root gave
   * full access to, or the individual powers the root chose to delegate. */
  const isSuperAdmin = superAccess.full;
  const isRootAdmin = superAccess.isRoot;
  const canManageStaff = hasSuperPrivilege(superAccess, 'manageStaff');
  const canPromoteCustomers = hasSuperPrivilege(superAccess, 'promoteCustomers');
  const canAssignOwners = hasSuperPrivilege(superAccess, 'assignOwners');
  const canOverdraft = hasSuperPrivilege(superAccess, 'overdraft');
  const canManageSettings = hasSuperPrivilege(superAccess, 'manageSettings');
  const canBackupRestore = hasSuperPrivilege(superAccess, 'backupRestore');
  const canRunBatchEngines = hasSuperPrivilege(superAccess, 'batchEngines');
  const canSeeFullAudit = hasSuperPrivilege(superAccess, 'fullAudit');
  const canSeeSettings =
    canManageStaff || canManageSettings || canBackupRestore || canSeeFullAudit;
  // Full Super Administrators are never limited by the per-customer permission/capability toggles.
  const effectivePermissions = isSuperAdmin ? DEFAULT_ADMIN_PERMISSIONS : permissions;
  const effectiveCapabilities = isSuperAdmin ? DEFAULT_ADMIN_CAPABILITIES : capabilities;
  const hasAnySuperPrivilege =
    isSuperAdmin || Object.values(superAccess.privileges || {}).some(Boolean);
  const consoleLabel = isSuperAdmin
    ? isRootAdmin
      ? 'Super Administrator'
      : 'Super Administrator (delegated)'
    : isReadOnly
      ? 'Auditor Console (Read-Only)'
      : hasAnySuperPrivilege
        ? 'Administrator · Super Admin powers'
        : 'Limited Administrator';

  // ⌘K / Ctrl+K opens Chase Online global search bar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
        setAlertsOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  const notify = useCallback((kind: 'success' | 'error' | 'info', text: string) => {
    pushToast(kind, text);
  }, []);

  const api = useCallback(
    async <T,>(path: string, init: RequestInit = {}, overrideToken?: string): Promise<T> => {
      const activeTok = overrideToken !== undefined ? overrideToken : token;
      return adminFetch<T>(path, init, activeTok);
    },
    [token]
  );

  const loadSelectedUser = useCallback(
    async (id: string, activeToken = token) => {
      const result = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(id)}`,
        {},
        activeToken
      );
      setSelectedUser(result.user);
      setUserJson(stringifyUserJson(result.user));
      setQuickAcctId(result.user.accounts?.[0]?.id || '');
      return result.user;
    },
    [api, token]
  );

  const loadData = useCallback(
    async (activeToken = token, activeRange = range) => {
      const [overviewRes, userRes, auditRes, txRes, msgRes, adminsRes] = await Promise.all([
        api<{ metrics: AdminMetrics; recentAudit: AuditEntry[]; analytics?: OverviewAnalytics }>(
          `/api/admin/overview?range=${activeRange}`,
          {},
          activeToken
        ),
        api<{ users: AdminUserRow[] }>('/api/admin/users', {}, activeToken),
        api<{ audit: AuditEntry[]; integrity?: AuditIntegrity; stats?: AuditStats }>('/api/admin/audit?limit=5000', {}, activeToken),
        api<{ transactions: GlobalTransaction[] }>(
          '/api/admin/transactions?limit=5000',
          {},
          activeToken
        ),
        api<{ threads: AdminMessageThread[] }>('/api/admin/messages', {}, activeToken).catch(
          () => ({ threads: [] })
        ),
        api<{ admins: AdminAccountRow[] }>('/api/admin/admins', {}, activeToken).catch(
          () => ({ admins: [] })
        ),
      ]);
      setMetrics(overviewRes.metrics);
      if (overviewRes.analytics) setAnalytics(overviewRes.analytics);
      setUsers(userRes.users);
      setAudit(auditRes.audit);
      setAuditIntegrity(auditRes.integrity ?? null);
      setAuditStats(auditRes.stats ?? null);
      setGlobalTransactions(txRes.transactions);
      setMessageThreads(msgRes.threads || []);
      if (adminsRes.admins.length > 0) setAdminAccounts(adminsRes.admins);
      return userRes.users;
    },
    [api, range, token]
  );

  const mountedRef = useRef(true);
  const authSeqRef = useRef(0);
  const lastInitialTokenRef = useRef(initialToken);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const rangeRef = useRef(range);
  rangeRef.current = range;
  const onTokenChangeRef = useRef(onTokenChange);
  onTokenChangeRef.current = onTokenChange;
  const onAccessRevokedRef = useRef(onAccessRevoked);
  onAccessRevokedRef.current = onAccessRevoked;
  const leaveAdminSession = useCallback((message: string) => {
    tokenRef.current = '';
    writeAdminToken(null);
    onTokenChangeRef.current?.('');
    setToken('');
    setAuthenticated(false);
    setSuperAccess(NO_SUPER_ACCESS);
    setLinkedUserId(null);
    setTab('overview');
    setLoginError(message);
    void onAccessRevokedRef.current?.();
  }, []);

  const hydrateSession = useCallback(
    async (candidateToken: string) => {
      const seq = ++authSeqRef.current;
      try {
        const me = await adminFetch<{
          admin: {
            username: string;
            label: string;
            role: 'admin' | 'auditor';
            isSuperAdmin?: boolean;
            isRoot?: boolean;
            superPrivileges?: AdminSuperPrivileges;
            linkedUserId?: string | null;
            linkedCheckingAccounts?: LinkedCheckingAccount[];
            supportContact?: { email: string; phone: string };
            away?: boolean;
            coverageAdminId?: string | null;
            coverageOptions?: { id: string; fullName: string; username: string }[];
            permissions: AdminPermissions;
            capabilities?: AdminCapabilities;
          };
          token?: string;
        }>('/api/admin/me', {}, candidateToken);
        if (!mountedRef.current || authSeqRef.current !== seq) return;

        const resolvedTok = me.token || candidateToken;
        if (resolvedTok) {
          tokenRef.current = resolvedTok;
          setToken(resolvedTok);
          writeAdminToken(resolvedTok);
          onTokenChangeRef.current?.(resolvedTok);
        }
        const nextAccess = resolveSuperAccess(me.admin);
        setSuperAccess(nextAccess);
        const settingsVisible =
          nextAccess.full ||
          nextAccess.privileges.manageStaff ||
          nextAccess.privileges.manageSettings ||
          nextAccess.privileges.backupRestore ||
          nextAccess.privileges.fullAudit;
        if (!settingsVisible) {
          setTab((prev) => (prev === 'settings' ? 'overview' : prev));
        }
        setPermissions(me.admin.permissions || DEFAULT_ADMIN_PERMISSIONS);
        setCapabilities(me.admin.capabilities || DEFAULT_ADMIN_CAPABILITIES);
        setLinkedUserId(me.admin.linkedUserId || null);
        setLinkedCheckingAccounts(me.admin.linkedCheckingAccounts || []);
        if (me.admin.supportContact) setOwnSupportContact(me.admin.supportContact);
        setOwnAway(me.admin.away === true);
        setOwnCoverageAdminId(me.admin.coverageAdminId || null);
        if (me.admin.coverageOptions) setCoverageOptions(me.admin.coverageOptions);
        setAdminName(me.admin.label);
        setCurrentAdminRole(me.admin.role || 'admin');
        setCurrentAdminUsername(me.admin.username);
        setAuthenticated(true);

        const [settingsRes, adminsRes, overviewRes, userRes, auditRes, txRes, msgRes] = await Promise.all([
          adminFetch<{ settings: SimulatorSettings }>('/api/admin/settings', {}, resolvedTok),
          adminFetch<{ admins: AdminAccountRow[] }>('/api/admin/admins', {}, resolvedTok),
          adminFetch<{ metrics: AdminMetrics; recentAudit: AuditEntry[]; analytics?: OverviewAnalytics }>(
            `/api/admin/overview?range=${rangeRef.current}`,
            {},
            resolvedTok
          ),
          adminFetch<{ users: AdminUserRow[] }>('/api/admin/users', {}, resolvedTok),
          adminFetch<{ audit: AuditEntry[]; integrity?: AuditIntegrity; stats?: AuditStats }>('/api/admin/audit?limit=5000', {}, resolvedTok),
          adminFetch<{ transactions: GlobalTransaction[] }>(
            '/api/admin/transactions?limit=5000',
            {},
            resolvedTok
          ),
          adminFetch<{ threads: AdminMessageThread[] }>('/api/admin/messages', {}, resolvedTok).catch(
            () => ({ threads: [] })
          ),
        ]);
        if (!mountedRef.current || authSeqRef.current !== seq) return;

        setSimulatorSettings(settingsRes.settings);
        setAdminAccounts(adminsRes.admins);
        setMetrics(overviewRes.metrics);
        if (overviewRes.analytics) setAnalytics(overviewRes.analytics);
        setUsers(userRes.users);
        setAudit(auditRes.audit);
        setAuditIntegrity(auditRes.integrity ?? null);
        setAuditStats(auditRes.stats ?? null);
        setGlobalTransactions(txRes.transactions);
        setMessageThreads(msgRes.threads || []);

        if (userRes.users.length > 0) {
          const preferred =
            userRes.users.find((u) => u.username === 'chase') || userRes.users[0];
          const selectedRes = await adminFetch<{ user: User }>(
            `/api/admin/users/${encodeURIComponent(preferred.id)}`,
            {},
            resolvedTok
          ).catch(() => null);
          if (!mountedRef.current || authSeqRef.current !== seq || !selectedRes) return;
          setSelectedUser(selectedRes.user);
          setUserJson(stringifyUserJson(selectedRes.user));
          setQuickAcctId(selectedRes.user.accounts?.[0]?.id || '');
        } else {
          setSelectedUser(null);
          setUserJson('');
        }
      } catch (err) {
        if (!mountedRef.current || authSeqRef.current !== seq) return;
        if (err instanceof AdminApiError && err.status === 401) {
          leaveAdminSession('Your administrator access was removed. You can keep using online banking as a customer.');
        } else {
          notify('error', err instanceof Error ? err.message : 'Could not verify admin session.');
        }
      }
    },
    [notify]
  );

  // Restore any existing admin session once in the background without blocking the page
  useEffect(() => {
    mountedRef.current = true;
    void hydrateSession(initialToken || readAdminToken());
    return () => {
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only adopt initialToken if the parent explicitly provides a new non-empty token
  useEffect(() => {
    if (initialToken === lastInitialTokenRef.current) return;
    lastInitialTokenRef.current = initialToken;
    if (initialToken && initialToken !== tokenRef.current) {
      tokenRef.current = initialToken;
      setToken(initialToken);
      writeAdminToken(initialToken);
      void hydrateSession(initialToken);
    }
  }, [initialToken, hydrateSession]);

  useEffect(() => {
    if (!authenticated || !token) return;
    const timer = window.setInterval(() => {
      void loadData().catch((err) => {
        if (err instanceof AdminApiError && err.status === 401) {
          leaveAdminSession('Your administrator access was removed. You can keep using online banking as a customer.');
        }
      });
    }, 30000);
    return () => window.clearInterval(timer);
  }, [authenticated, token, loadData]);

  // Refresh the support inbox even when the tab is in the background so desktop
  // alerts can fire. Super Administrator gets the same alerts while this console is open.
  useEffect(() => {
    if (!authenticated || !token) return;
    seenSupportMessageIds.current = null;
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const result = await api<{ threads: AdminMessageThread[] }>('/api/admin/messages', {}, token);
        const me = await api<{
          admin: {
            permissions: AdminPermissions;
            capabilities?: AdminCapabilities;
            role: 'admin' | 'auditor';
            isSuperAdmin?: boolean;
            isRoot?: boolean;
            superPrivileges?: AdminSuperPrivileges;
            linkedUserId?: string | null;
            linkedCheckingAccounts?: LinkedCheckingAccount[];
            supportContact?: { email: string; phone: string };
            away?: boolean;
            coverageAdminId?: string | null;
            coverageOptions?: { id: string; fullName: string; username: string }[];
          };
        }>('/api/admin/me', {}, token);
        if (active) {
          setMessageThreads(result.threads);
          const incoming = result.threads.flatMap((t) =>
            (t.messages || [])
              .filter((m) => m.sender === 'customer')
              .map((m) => ({ id: m.id, threadId: t.userId, title: t.fullName, body: m.body }))
          );
          const taken = takeNewMessageIds(seenSupportMessageIds.current, incoming.map((m) => m.id));
          seenSupportMessageIds.current = taken.seen;
          const fresh = incoming.filter((m) => taken.fresh.includes(m.id));
          const lookingAt = (threadId: string) =>
            !document.hidden && tabRef.current === 'messages' && selectedUserIdRef.current === threadId;
          const actionable = fresh.filter((m) => !lookingAt(m.threadId));
          if (actionable.length === 1) {
            const msg = actionable[0];
            const open = () => openChatRef.current(msg.threadId);
            if (document.hidden) showDesktopNotification({ id: msg.id, title: msg.title, body: msg.body, tag: `admin-${msg.threadId}` }, open);
            else notify('info', `${msg.title}: ${msg.body.slice(0, 80)}`);
          } else if (actionable.length > 1) {
            const open = () => openChatRef.current(actionable[0].threadId);
            if (document.hidden) {
              showDesktopNotification(
                { id: actionable[0].id, title: `${actionable.length} new messages`, body: actionable.map((m) => m.title).slice(0, 3).join(', '), tag: 'admin-inbox' },
                open
              );
            } else {
              notify('info', `${actionable.length} new customer messages`);
            }
          }
          setPermissions(me.admin.permissions || DEFAULT_ADMIN_PERMISSIONS);
          if (me.admin.capabilities) setCapabilities(me.admin.capabilities);
          setCurrentAdminRole(me.admin.role || 'admin');
          // Super Administrator access can be granted or revoked at any moment by the root.
          setSuperAccess(resolveSuperAccess(me.admin));
          setLinkedUserId(me.admin.linkedUserId || null);
          setLinkedCheckingAccounts(me.admin.linkedCheckingAccounts || []);
          if (me.admin.supportContact) setOwnSupportContact(me.admin.supportContact);
          setOwnAway(me.admin.away === true);
          setOwnCoverageAdminId(me.admin.coverageAdminId || null);
          if (me.admin.coverageOptions) setCoverageOptions(me.admin.coverageOptions);
        }
      } catch (err) {
        if (active && err instanceof AdminApiError && err.status === 401) {
          leaveAdminSession('Your administrator access was removed. You can keep using online banking as a customer.');
        }
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [authenticated, token, api]);

  const handleRangeChange = async (nextRange: CashflowRange) => {
    setRange(nextRange);
    try {
      const overviewRes = await api<{
        metrics: AdminMetrics;
        analytics?: OverviewAnalytics;
      }>(`/api/admin/overview?range=${nextRange}`);
      setMetrics(overviewRes.metrics);
      if (overviewRes.analytics) setAnalytics(overviewRes.analytics);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update chart range.');
    }
  };

  const signIn = async (
    e?: React.FormEvent,
    creds: { username: string; password: string } = { username: loginUser, password: loginPass }
  ) => {
    e?.preventDefault();
    const seq = ++authSeqRef.current;
    setBusy(true);
    setLoginError('');
    try {
      const res = await api<{
        token: string;
        admin: {
          username: string;
          label: string;
          role: 'admin' | 'auditor';
          isSuperAdmin?: boolean;
          isRoot?: boolean;
          superPrivileges?: AdminSuperPrivileges;
          permissions?: AdminPermissions;
          capabilities?: AdminCapabilities;
          linkedUserId?: string | null;
        };
      }>(
        '/api/admin/login',
        { method: 'POST', body: JSON.stringify(creds) },
        ''
      );
      if (!mountedRef.current || authSeqRef.current !== seq) return;
      tokenRef.current = res.token;
      writeAdminToken(res.token);
      onTokenChangeRef.current?.(res.token);
      setAdminName(res.admin.label);
      setCurrentAdminRole(res.admin.role || 'admin');
      setCurrentAdminUsername(res.admin.username);
      setSuperAccess(resolveSuperAccess(res.admin));
      setPermissions(res.admin.permissions || DEFAULT_ADMIN_PERMISSIONS);
      setCapabilities(res.admin.capabilities || DEFAULT_ADMIN_CAPABILITIES);
      setLinkedUserId(res.admin.linkedUserId || null);
      setTab('overview');
      setOwnerFilter('all');
      setToken(res.token);
      setAuthenticated(true);
      void hydrateSession(res.token);
    } catch (err) {
      if (!mountedRef.current || authSeqRef.current !== seq) return;
      setLoginError(err instanceof Error ? err.message : 'Administrator sign-in failed.');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const signOut = async () => {
    authSeqRef.current += 1;
    try {
      await api('/api/admin/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    tokenRef.current = '';
    writeAdminToken(null);
    onTokenChangeRef.current?.('');
    setToken('');
    setAuthenticated(false);
    setSuperAccess(NO_SUPER_ACCESS);
    setLinkedUserId(null);
    setTab('overview');
    setOwnerFilter('all');
    onExit();
  };

  const handleSwitchToCustomer = async () => {
    if (!linkedUserId) return;
    setBusy(true);
    try {
      const res = await api<{ token: string; user: User }>(
        '/api/admin/switch-to-customer',
        { method: 'POST', body: '{}' }
      );
      adoptSessionToken(res.token);
      notify('info', 'Switching to your personal Chase banking workspace…');
      if (onSwitchToCustomer) {
        onSwitchToCustomer(res.user, res.token);
      } else {
        onExit();
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not switch to customer view.');
    } finally {
      setBusy(false);
    }
  };

  const acceptUpdatedUser = async (updated: User, successMsg: string) => {
    setSelectedUser(updated);
    setUserJson(stringifyUserJson(updated));
    await loadData();
    notify('success', successMsg);
  };

  const selectUserAndMaybeGo = async (id: string | null, targetTab?: AdminTab) => {
    if (!id) {
      setSelectedUser(null);
      setUserJson('');
      return;
    }
    setBusy(true);
    try {
      await loadSelectedUser(id);
      if (targetTab) setTab(targetTab);
    } catch (err) {
      if (targetTab === 'messages') setTab('messages');
      notify('error', err instanceof Error ? err.message : 'Could not load customer profile.');
    } finally {
      setBusy(false);
    }
  };
  selectedUserIdRef.current = selectedUser?.id || null;
  openChatRef.current = (userId: string) => {
    void selectUserAndMaybeGo(userId, 'messages');
  };

  const impersonateById = async (id: string, fullName?: string) => {
    setBusy(true);
    try {
      const res = await api<{ token: string; user: User }>(
        `/api/admin/users/${encodeURIComponent(id)}/impersonate`,
        { method: 'POST', body: '{}' }
      );
      notify('info', `Opening customer banking preview as ${fullName || res.user.fullName}…`);
      onImpersonate(res.user, res.token);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not launch customer preview.');
    } finally {
      setBusy(false);
    }
  };

  /* --------------------------- Mutation Handlers -------------------------- */


  const handlePromote = async (role: 'admin' | 'auditor' = 'admin'): Promise<boolean> => {
    if (!selectedUser || !canPromoteCustomers) return false;
    setBusy(true);
    try {
      await api(`/api/admin/users/${encodeURIComponent(selectedUser.id)}/promote`, {
        method: 'POST',
        body: JSON.stringify({ confirm: true, role }),
      });
      await loadData();
      await loadSelectedUser(selectedUser.id);
      notify(
        'success',
        `Linked ${role === 'auditor' ? 'read-only auditor' : 'limited administrator'} access enabled for @${selectedUser.username}.`
      );
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not promote customer.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleAssignOwner = async (userId: string, adminId: string | null): Promise<boolean> => {
    if (!canAssignOwners) return false;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(userId)}/assign-admin`,
        { method: 'PUT', body: JSON.stringify({ adminId }) }
      );
      if (selectedUser?.id === userId) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      }
      await loadData();
      notify('success', 'Updated customer staff assignment.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not reassign customer.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (payload: {
    username: string;
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    ownerAdminId?: string | null;
  }): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ user: User }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await acceptUpdatedUser(res.user, `Created test profile @${res.user.username}.`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not create customer.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleBulkUsers = async (
    ids: string[],
    action: 'suspend' | 'reactivate' | 'delete',
    confirmText?: string
  ): Promise<boolean> => {
    setBusy(true);
    try {
      await api('/api/admin/users/bulk', {
        method: 'POST',
        body: JSON.stringify({ ids, action, ...(confirmText ? { confirmText } : {}) }),
      });
      const loaded = await loadData();
      if (selectedUser && ids.includes(selectedUser.id)) {
        if (action === 'delete') {
          if (loaded[0]) await loadSelectedUser(loaded[0].id);
          else {
            setSelectedUser(null);
            setUserJson('');
          }
        } else {
          await loadSelectedUser(selectedUser.id);
        }
      }
      notify('success', `Bulk ${action} completed (${ids.length} customers).`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Bulk action failed.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveUserObject = async (updated: User, msg = 'Profile saved.'): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(updated.id)}`,
        { method: 'PUT', body: JSON.stringify({ user: updated }) }
      );
      await acceptUpdatedUser(res.user, msg);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save customer record.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRawJson = async () => {
    if (!selectedUser) return;
    try {
      const parsed = JSON.parse(userJson) as User;
      await handleSaveUserObject({ ...parsed, id: selectedUser.id }, 'Full simulator JSON record saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Invalid JSON syntax.');
    }
  };

  const handleToggleUserStatus = async () => {
    if (!selectedUser) return;
    const nextStatus = selectedUser.status === 'suspended' ? 'active' : 'suspended';
    await handleSaveUserObject(
      { ...selectedUser, status: nextStatus },
      `Customer @${selectedUser.username} marked ${nextStatus}.`
    );
  };

  const handleDeleteUser = async () => {
    if (!selectedUser) return;
    setBusy(true);
    try {
      const removedUsername = selectedUser.username;
      await api(`/api/admin/users/${encodeURIComponent(selectedUser.id)}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirm: true }),
      });
      const loaded = await loadData();
      if (loaded[0]) await loadSelectedUser(loaded[0].id);
      else {
        setSelectedUser(null);
        setUserJson('');
      }
      notify('success', `Deleted test profile @${removedUsername}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not delete customer.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSessions = async () => {
    if (!selectedUser) return;
    setBusy(true);
    try {
      await api(`/api/admin/users/${encodeURIComponent(selectedUser.id)}/revoke-sessions`, {
        method: 'POST',
        body: '{}',
      });
      await loadData();
      notify('success', `Revoked all active sessions for @${selectedUser.username}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not revoke sessions.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetUserPassword = async (password: string): Promise<boolean> => {
    if (!selectedUser) return false;
    setBusy(true);
    try {
      await api(`/api/admin/users/${encodeURIComponent(selectedUser.id)}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password, confirm: true }),
      });
      await loadData();
      notify('success', `Password updated & sessions revoked for @${selectedUser.username}.`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not reset password.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateHistory = async (payload: {
    startDate: string;
    endDate: string;
    cadence: 'daily' | 'weekly' | 'monthly' | 'yearly';
    perPeriod: number;
    accountId?: string | null;
    randomize?: boolean;
  }) => {
    if (!selectedUser) return;
    setBusy(true);
    try {
      const res = await api<{
        user: User;
        eventsGenerated: number;
        transactionsAdded: number;
      }>(`/api/admin/users/${encodeURIComponent(selectedUser.id)}/generate-transactions`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await acceptUpdatedUser(
        res.user,
        `Generated ${(res.transactionsAdded ?? 0).toLocaleString()} ledger entries across ${(res.eventsGenerated ?? 0).toLocaleString()} test events.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not generate history.');
    } finally {
      setBusy(false);
    }
  };

  // Account CRUD
  const handleCreateAccount = async (payload: {
    type: AccountType;
    name: string;
    balance: number;
    creditLimit?: number;
    openedDate?: string;
  }): Promise<boolean> => {
    if (!selectedUser) return false;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/accounts`,
        { method: 'POST', body: JSON.stringify(payload) }
      );
      await acceptUpdatedUser(res.user, `Opened simulated ${payload.type} account.`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not create account.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAccount = async (accountId: string, patch: AccountPatchPayload) => {
    if (!selectedUser) return;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/accounts/${encodeURIComponent(
          accountId
        )}`,
        { method: 'PUT', body: JSON.stringify({ account: patch }) }
      );
      await acceptUpdatedUser(res.user, 'Account settings & balance saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save account.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    if (!selectedUser) return;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/accounts/${encodeURIComponent(
          accountId
        )}`,
        { method: 'DELETE', body: JSON.stringify({ confirm: true }) }
      );
      await acceptUpdatedUser(res.user, 'Simulated account deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not delete account.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkAccounts = async (
    accountIds: string[],
    action: 'lock' | 'unlock' | 'delete',
    confirmText?: string
  ): Promise<boolean> => {
    if (!selectedUser) return false;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/accounts/bulk`,
        {
          method: 'POST',
          body: JSON.stringify({ accountIds, action, ...(confirmText ? { confirmText } : {}) }),
        }
      );
      await acceptUpdatedUser(res.user, `Bulk account ${action} completed.`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Bulk account action failed.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleOverdraftAccount = async (payload: {
    userId: string;
    accountId: string;
    targetBalance?: number;
    amount?: number;
    recordTransaction?: boolean;
    description?: string;
    category?: string;
    date?: string;
    status?: 'posted' | 'pending';
  }): Promise<boolean> => {
    setBusy(true);
    try {
      const { userId, accountId, ...body } = payload;
      const res = await api<{ user: User; newBalance: number }>(
        `/api/admin/users/${encodeURIComponent(userId)}/accounts/${encodeURIComponent(
          accountId
        )}/overdraft`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        }
      );
      if (selectedUser?.id === userId) {
        await acceptUpdatedUser(
          res.user,
          `Account balance updated to ${fmtMoneyFull(res.newBalance)}.`
        );
      } else {
        await loadData();
        notify('success', `Account balance updated to ${fmtMoneyFull(res.newBalance)}.`);
      }
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not overdraft account balance.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Ledger CRUD
  const handleCreateLedgerEntry = async (payload: {
    userId: string;
    accountId: string;
    description: string;
    amount: number;
    category: string;
    date: string;
    status: 'posted' | 'pending';
  }): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(payload.userId)}/transactions`,
        {
          method: 'POST',
          body: JSON.stringify({
            accountId: payload.accountId,
            transaction: {
              description: payload.description,
              amount: payload.amount,
              category: payload.category,
              date: payload.date,
              status: payload.status,
            },
          }),
        }
      );
      if (selectedUser?.id === payload.userId) {
        await acceptUpdatedUser(res.user, 'Ledger entry posted & account balance reconciled.');
      } else {
        await loadData();
        notify('success', 'Ledger entry posted & balance reconciled.');
      }
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not post ledger entry.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateLedgerEntry = async (
    userId: string,
    txId: string,
    patch: {
      description: string;
      amount: number;
      category: string;
      status: 'posted' | 'pending';
    }
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(userId)}/transactions/${encodeURIComponent(txId)}`,
        { method: 'PUT', body: JSON.stringify({ transaction: patch }) }
      );
      if (selectedUser?.id === userId) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      }
      await loadData();
      notify('success', 'Ledger entry updated & balance adjusted by delta.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update ledger entry.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLedgerEntry = async (userId: string, txId: string) => {
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(userId)}/transactions/${encodeURIComponent(txId)}`,
        { method: 'DELETE', body: JSON.stringify({ confirm: true }) }
      );
      if (selectedUser?.id === userId) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      }
      await loadData();
      notify('success', 'Ledger entry deleted & amount reversed from balance.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not delete ledger entry.');
    } finally {
      setBusy(false);
    }
  };

  // Operations: Transfers, Payees, Schedules, Disputes
  const handleAdminTransfer = async (payload: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    description: string;
    transferType?: string;
  }): Promise<boolean> => {
    if (!selectedUser) return false;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/transfers`,
        { method: 'POST', body: JSON.stringify(payload) }
      );
      await acceptUpdatedUser(res.user, 'Simulated transfer posted & both accounts reconciled.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Transfer failed.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSendFromLinkedChecking = async (payload: {
    userId: string;
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    memo: string;
  }): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{
        user: User;
        linkedCheckingAccounts?: LinkedCheckingAccount[];
      }>(
        `/api/admin/users/${encodeURIComponent(payload.userId)}/send-from-checking`,
        {
          method: 'POST',
          body: JSON.stringify({
            fromAccountId: payload.fromAccountId,
            toAccountId: payload.toAccountId,
            amount: payload.amount,
            memo: payload.memo,
          }),
        }
      );
      if (res.linkedCheckingAccounts) {
        setLinkedCheckingAccounts(res.linkedCheckingAccounts);
      }
      await acceptUpdatedUser(
        res.user,
        `Sent $${Number(payload.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} from your checking account to @${res.user.username}.`
      );
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not send funds from checking.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePayee = async (payload: {
    name: string;
    accountNumber: string;
    category: string;
  }): Promise<boolean> => {
    if (!selectedUser) return false;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/payees`,
        { method: 'POST', body: JSON.stringify(payload) }
      );
      await acceptUpdatedUser(res.user, `Added payee ${payload.name}.`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not add payee.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePayee = async (
    payeeId: string,
    patch: { name: string; accountNumber: string; category: string }
  ): Promise<boolean> => {
    if (!selectedUser) return false;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/payees/${encodeURIComponent(
          payeeId
        )}`,
        { method: 'PUT', body: JSON.stringify({ payee: patch }) }
      );
      await acceptUpdatedUser(res.user, 'Payee updated.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update payee.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePayee = async (payeeId: string) => {
    if (!selectedUser) return;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/payees/${encodeURIComponent(
          payeeId
        )}`,
        { method: 'DELETE', body: JSON.stringify({ confirm: true }) }
      );
      await acceptUpdatedUser(res.user, 'Payee & linked schedules removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not delete payee.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSchedule = async (payload: {
    kind: 'transfer' | 'bill' | 'card' | 'loan';
    label: string;
    fromAccountId: string;
    toAccountId?: string;
    payeeId?: string;
    amount: number;
    date: string;
    frequency: 'once' | 'monthly';
  }): Promise<boolean> => {
    if (!selectedUser) return false;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/scheduled`,
        { method: 'POST', body: JSON.stringify({ payment: payload }) }
      );
      await acceptUpdatedUser(res.user, 'Scheduled instruction created.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not create schedule.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSchedule = async (
    paymentId: string,
    patch: Record<string, unknown>
  ): Promise<boolean> => {
    if (!selectedUser) return false;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/scheduled/${encodeURIComponent(
          paymentId
        )}`,
        { method: 'PUT', body: JSON.stringify({ payment: patch }) }
      );
      await acceptUpdatedUser(res.user, 'Scheduled instruction updated.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update schedule.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSchedule = async (paymentId: string) => {
    if (!selectedUser) return;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/scheduled/${encodeURIComponent(
          paymentId
        )}`,
        { method: 'DELETE', body: JSON.stringify({ confirm: true }) }
      );
      await acceptUpdatedUser(res.user, 'Scheduled instruction deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not delete schedule.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenDispute = async (payload: {
    accountId: string;
    transactionId: string;
    reason: string;
  }): Promise<boolean> => {
    if (!selectedUser) return false;
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(selectedUser.id)}/disputes`,
        { method: 'POST', body: JSON.stringify(payload) }
      );
      await acceptUpdatedUser(res.user, 'Opened test card dispute.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not open dispute.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSetDisputeStatus = async (
    userId: string,
    disputeId: string,
    status: 'open' | 'resolved' | 'denied'
  ) => {
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(userId)}/disputes/${encodeURIComponent(disputeId)}`,
        { method: 'PUT', body: JSON.stringify({ status }) }
      );
      if (selectedUser?.id === userId) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      }
      await loadData();
      notify('success', `Dispute marked ${status}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update dispute.');
    } finally {
      setBusy(false);
    }
  };

  const handleIssueRefund = async (userId: string, disputeId: string) => {
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(userId)}/disputes/${encodeURIComponent(
          disputeId
        )}/refund`,
        { method: 'POST', body: JSON.stringify({ confirm: true }) }
      );
      if (selectedUser?.id === userId) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      }
      await loadData();
      notify('success', 'Simulated card-credit refund posted & dispute resolved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not issue refund.');
    } finally {
      setBusy(false);
    }
  };

  // Batch Scheduled Payments & Month-End Statement Close Engine
  const handleProcessScheduled = async (opts: {
    userId?: string;
    paymentId?: string;
    forceAll?: boolean;
    allowOverdraft?: boolean;
  }) => {
    setBusy(true);
    try {
      const res = await api<{
        processedCount: number;
        totalAmount: number;
        user?: User;
      }>('/api/admin/process-scheduled', {
        method: 'POST',
        body: JSON.stringify(opts),
      });
      if (res.user && selectedUser?.id === res.user.id) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      } else if (selectedUser) {
        await loadSelectedUser(selectedUser.id).catch(() => undefined);
      }
      await loadData();
      notify(
        'success',
        res.processedCount > 0
          ? `Executed ${res.processedCount} scheduled payment(s) totaling ${fmtMoneyFull(res.totalAmount)}.`
          : 'No scheduled payments were eligible to execute.'
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not process scheduled payments.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunMonthEndClose = async (opts: { userId?: string }) => {
    setBusy(true);
    try {
      const res = await api<{
        interestCredited: number;
        statementsCut: number;
        pointsAwarded: number;
        user?: User;
      }>('/api/admin/month-end-close', {
        method: 'POST',
        body: JSON.stringify(opts),
      });
      if (res.user && selectedUser?.id === res.user.id) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      } else if (selectedUser) {
        await loadSelectedUser(selectedUser.id).catch(() => undefined);
      }
      await loadData();
      notify(
        'success',
        `Month-end close complete: ${fmtMoneyFull(res.interestCredited)} APY interest credited, ${res.statementsCut ?? 0} card statement(s) cut, +${(res.pointsAwarded ?? 0).toLocaleString()} pts.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not run month-end close.');
    } finally {
      setBusy(false);
    }
  };

  // Secure Client Messaging & Custom Dashboard Banner Handlers
  const handleSendAdvisorMessage = async (
    userId: string,
    payload: { subject: string; category: SecureMessageCategory; body: string }
  ) => {
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(userId)}/messages`,
        { method: 'POST', body: JSON.stringify(payload) }
      );
      if (selectedUser?.id === userId) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      }
      await loadData();
      notify('success', 'Message sent.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkThreadRead = async (userId: string) => {
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(userId)}/messages/read`,
        { method: 'POST' }
      );
      if (selectedUser?.id === userId) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      }
      await loadData();
    } catch {
      /* ignore */
    }
  };

  const handleUpdateAccountNotice = async (
    userId: string,
    notice: {
      tone: 'info' | 'warning' | 'urgent' | 'success';
      title: string;
      message: string;
      dismissible: boolean;
    } | null
  ) => {
    setBusy(true);
    try {
      const res = await api<{ user: User }>(
        `/api/admin/users/${encodeURIComponent(userId)}/notice`,
        { method: 'PUT', body: JSON.stringify({ notice }) }
      );
      if (selectedUser?.id === userId) {
        setSelectedUser(res.user);
        setUserJson(stringifyUserJson(res.user));
      }
      await loadData();
      notify(
        'success',
        notice
          ? 'Published custom banner onto customer online banking dashboard.'
          : 'Cleared custom dashboard banner.'
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update customer banner.');
    } finally {
      setBusy(false);
    }
  };

  // Settings, Staff, Backup & Reset
  const handleSaveSettings = async () => {
    setBusy(true);
    try {
      /* Support numbers are Super Administrator (Platform Settings) only — never send them from another admin.
       * The default (root) support contact stays with the environment root, so delegates omit it. */
      const payload: SimulatorSettings = canManageSettings
        ? isRootAdmin
          ? simulatorSettings
          : { ...simulatorSettings, rootSupportContact: undefined }
        : {
            allowEnrollment: simulatorSettings.allowEnrollment,
            allowCustomerPasswordReset: simulatorSettings.allowCustomerPasswordReset,
          };
      const res = await api<{ settings: SimulatorSettings }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings: payload }),
      });
      setSimulatorSettings(res.settings);
      await loadData();
      void loadPublicConfig();
      notify('success', 'Simulator settings saved.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAdmin = async (payload: {
    username: string;
    fullName: string;
    password: string;
    role: 'admin' | 'auditor';
    createCustomerProfile?: boolean;
    email?: string;
    superAdmin?: boolean;
    superPrivileges?: AdminSuperPrivileges;
  }): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ admin: AdminAccountRow; user?: User }>('/api/admin/admins', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadData();
      const superNote = res.admin.superAdmin
        ? ' Full Super Administrator access granted.'
        : countSuperPrivileges(res.admin.superPrivileges) > 0
          ? ` ${countSuperPrivileges(res.admin.superPrivileges)} Super Administrator privilege(s) granted.`
          : '';
      notify(
        'success',
        res.user
          ? `Created ${res.admin.role} account @${res.admin.username} with linked personal customer profile.${superNote}`
          : `Created ${res.admin.role} account @${res.admin.username}.${superNote}`
      );
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not create staff account.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateAdmin = async (
    admin: AdminAccountRow,
    patch: {
      supportContact?: { email: string; phone: string };
      username?: string;
      fullName?: string;
      lockMessage?: string;
      role?: 'admin' | 'auditor';
      status?: 'active' | 'disabled';
      password?: string;
      permissions?: AdminPermissions;
      capabilities?: AdminCapabilities;
      superAdmin?: boolean;
      superPrivileges?: AdminSuperPrivileges;
      away?: boolean;
      coverageAdminId?: string | null;
      replacementAdminId?: string | null;
    }
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ admin: AdminAccountRow; reassignedCount?: number }>(
        `/api/admin/admins/${encodeURIComponent(admin.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ ...patch, ...(patch.password ? { confirm: true } : {}) }),
        }
      );
      await loadData();
      if (selectedUser && (admin.linkedUserId === selectedUser.id || patch.replacementAdminId !== undefined)) {
        await loadSelectedUser(selectedUser.id).catch(() => undefined);
      }
      const suffix = res.reassignedCount ? ` Reassigned ${res.reassignedCount} customer(s).` : '';
      notify('success', `Updated staff account @${res.admin.username}.${suffix}`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update staff account.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAdmin = async (
    admin: AdminAccountRow,
    replacementAdminId?: string | null
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { confirm: true };
      if (replacementAdminId !== undefined) body.replacementAdminId = replacementAdminId;
      const res = await api<{ ok: boolean; reassignedCount?: number; preservedCustomerId?: string | null }>(
        `/api/admin/admins/${encodeURIComponent(admin.id)}`,
        {
          method: 'DELETE',
          body: JSON.stringify(body),
        }
      );
      await loadData();
      if (selectedUser) {
        await loadSelectedUser(selectedUser.id).catch(() => undefined);
      }
      const suffix = res.reassignedCount ? ` Reassigned ${res.reassignedCount} customer(s).` : '';
      notify(
        'success',
        admin.linkedUserId
          ? `Revoked staff access for @${admin.username} (personal customer profile preserved).${suffix}`
          : `Deleted staff account @${admin.username}.${suffix}`
      );
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not remove staff account.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeLinkedAdmin = async (
    adminId: string,
    replacementAdminId?: string | null
  ): Promise<boolean> => {
    const target = adminAccounts.find((a) => a.id === adminId);
    if (!target?.linkedUserId) return false;
    setBusy(true);
    try {
      const body: Record<string, unknown> = { confirm: true };
      if (replacementAdminId !== undefined) body.replacementAdminId = replacementAdminId;
      const res = await api<{ ok: boolean; reassignedCount?: number; preservedCustomerId?: string | null }>(
        `/api/admin/users/${encodeURIComponent(target.linkedUserId)}/demote`,
        { method: 'POST', body: JSON.stringify(body) }
      );
      await loadData();
      if (selectedUser) {
        await loadSelectedUser(selectedUser.id).catch(() => undefined);
      }
      const suffix = res.reassignedCount ? ` Reassigned ${res.reassignedCount} customer(s).` : '';
      notify('success', `Demoted @${target.username} to a customer. Staff access is gone.${suffix}`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not demote this administrator.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleLinkCustomer = async (
    admin: AdminAccountRow,
    payload:
      | { mode: 'create'; email: string }
      | { mode: 'existing'; userId: string; passwordSource: 'admin' | 'customer' }
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ admin: AdminAccountRow; user: User }>(
        `/api/admin/admins/${encodeURIComponent(admin.id)}/link-customer`,
        {
          method: 'POST',
          body: JSON.stringify(
            payload.mode === 'existing' ? { ...payload, confirm: true } : payload
          ),
        }
      );
      await loadData();
      notify('success', `Linked staff account @${res.admin.username} with customer profile @${res.user.username}.`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not link customer profile.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleReassignCustomers = async (
    admin: AdminAccountRow,
    replacementAdminId: string | null
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ reassignedCount: number }>(
        `/api/admin/admins/${encodeURIComponent(admin.id)}/reassign-customers`,
        {
          method: 'POST',
          body: JSON.stringify({ replacementAdminId }),
        }
      );
      await loadData();
      if (selectedUser) {
        await loadSelectedUser(selectedUser.id).catch(() => undefined);
      }
      notify('success', `Reassigned ${res.reassignedCount} customer(s) from @${admin.username}.`);
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not reassign customers.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSuperAdminSessions = async () => {
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; token: string }>('/api/admin/me/revoke-all-sessions', {
        method: 'POST',
        body: '{}',
      });
      if (res.token) {
        tokenRef.current = res.token;
        setToken(res.token);
        writeAdminToken(res.token);
        onTokenChangeRef.current?.(res.token);
      }
      await loadData(res.token || token);
      notify('success', 'All other Super Administrator sessions were revoked.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not revoke sessions.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeOwnPassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<boolean> => {
    setBusy(true);
    try {
      await api('/api/admin/me/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword, confirm: true }),
      });
      authSeqRef.current += 1;
      tokenRef.current = '';
      writeAdminToken(null);
      onTokenChangeRef.current?.('');
      setToken('');
      setAuthenticated(false);
      setSuperAccess(NO_SUPER_ACCESS);
      setLinkedUserId(null);
      setTab('overview');
      setLoginError('Password updated. Please sign in with your new administrator password.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not change password.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCoverage = async (away: boolean, coverageAdminId: string | null): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ away: boolean; coverageAdminId: string | null }>('/api/admin/me/coverage', {
        method: 'PUT',
        body: JSON.stringify({ away, coverageAdminId }),
      });
      setOwnAway(res.away);
      setOwnCoverageAdminId(res.coverageAdminId);
      notify('success', res.away ? 'Desk set away. Coverage will see your customer chats.' : 'You are back on your desk.');
      await loadData();
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update desk coverage.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateOwnSupportContact = async (
    email: string,
    phone: string
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await api<{ supportContact: { email: string; phone: string } }>(
        '/api/admin/me/support-contact',
        {
          method: 'PUT',
          body: JSON.stringify({ email: email.trim(), phone: phone.trim() }),
        }
      );
      setOwnSupportContact(res.supportContact);
      notify('success', 'Support email & phone saved for your customers.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update support contact.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBusy(true);
    try {
      const backup = await api<Record<string, unknown>>('/api/admin/backup');
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `chase-simulator-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      await loadData();
      notify('success', 'Full simulator backup JSON downloaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not download backup.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreBackup = async (
    file: File,
    confirmText: string,
    restoreAdmins = false
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const parsed = JSON.parse(await file.text());
      const res = await api<{ usersRestored: number; adminsRestored?: number }>('/api/admin/backup', {
        method: 'POST',
        body: JSON.stringify({ ...parsed, confirmText, restoreAdmins }),
      });
      const loaded = await loadData();
      if (loaded[0]) {
        await loadSelectedUser(loaded[0].id);
      } else {
        setSelectedUser(null);
        setUserJson('');
      }
      notify(
        'success',
        `Restored ${res.usersRestored} customer profile(s)${res.adminsRestored ? ` and ${res.adminsRestored} staff account(s)` : ''} from backup.`
      );
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not restore backup file.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleResetSimulator = async (confirmText: string): Promise<boolean> => {
    setBusy(true);
    try {
      await api('/api/admin/reset', {
        method: 'POST',
        body: JSON.stringify({ confirmText }),
      });
      const loaded = await loadData();
      if (loaded[0]) {
        await loadSelectedUser(loaded[0].id);
      } else {
        setSelectedUser(null);
        setUserJson('');
      }
      notify('success', 'Test customer data was reset.');
      return true;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Simulator reset failed.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  /* ------------------- Navigation, Search & Alerts Model ------------------ */

  const openDisputesCount = useMemo(
    () => (analytics?.disputes || []).filter((d) => d.status === 'open').length,
    [analytics]
  );

  const unreadMessagesCount = useMemo(
    () =>
      messageThreads.reduce((sum, t) => sum + (t.unreadForAdmin || 0), 0) ||
      analytics?.unreadMessagesCount ||
      0,
    [messageThreads, analytics]
  );

  const navItems: {
    id: AdminTab;
    label: string;
    esLabel: string;
    badge?: number;
  }[] = [
    { id: 'overview', label: isSuperAdmin || isReadOnly ? 'Overview' : 'My desk', esLabel: isSuperAdmin || isReadOnly ? 'Resumen' : 'Mi escritorio' },
    { id: 'users', label: 'Customers', esLabel: 'Clientes', badge: metrics?.users ?? users.length },
    { id: 'accounts', label: 'Accounts & cards', esLabel: 'Cuentas y tarjetas', badge: metrics?.accounts },
    { id: 'transactions', label: 'Ledger & statements', esLabel: 'Movimientos y estados' },
    {
      id: 'operations',
      label: 'Pay, Zelle® & disputes',
      esLabel: 'Pagos, Zelle® y disputas',
      badge: openDisputesCount > 0 ? openDisputesCount : undefined,
    },
    { id: 'wealth', label: 'Wealth, rewards & credit', esLabel: 'Inversiones, puntos y crédito' },
    {
      id: 'messages',
      label: 'Messages',
      esLabel: 'Mensajes',
      badge: unreadMessagesCount > 0 ? unreadMessagesCount : undefined,
    },
    {
      id: 'audit',
      label: 'Audit log',
      esLabel: 'Auditoría',
      badge:
        canSeeFullAudit && auditStats && auditStats.failedCount + auditStats.blockedCount > 0
          ? auditStats.failedCount + auditStats.blockedCount
          : undefined,
    },
    ...(canSeeSettings ? [{ id: 'settings' as const, label: 'Settings & backup', esLabel: 'Configuración y respaldo' }] : []),
  ];

  // Live Alerts (identical pattern to BankingDashboard.tsx)
  const adminAlerts = useMemo(() => {
    const list: { id: string; title: string; detail: string; action: () => void }[] = [];
    if (canSeeFullAudit) {
      const recentSecurityIssues = audit
        .filter((e) => (e.outcome === 'failed' || e.outcome === 'blocked') && Date.now() - Date.parse(e.createdAt || '') <= 24 * 60 * 60 * 1000)
        .slice(0, 4);
      for (const issue of recentSecurityIssues) {
        list.push({
          id: `audit-alert-${issue.id}`,
          title: `${issue.outcome === 'blocked' ? 'Blocked' : 'Failed'}: ${issue.action}`,
          detail: issue.reason || issue.summary || `Actor: ${issue.actor}`,
          action: () => {
            setTab('audit');
            setAlertsOpen(false);
          },
        });
      }
    }
    for (const thread of messageThreads.filter(t => t.unreadForAdmin > 0).slice(0, 5)) {
      list.push({ id: `message-${thread.userId}`, title: `${thread.unreadForAdmin} unread message(s) · ${thread.fullName}`, detail: 'Open the customer support conversation.', action: () => { void selectUserAndMaybeGo(thread.userId, 'messages'); } });
    }
    for (const d of (analytics?.disputes || []).filter((x) => x.status === 'open').slice(0, 4)) {
      list.push({
        id: `disp-${d.id}`,
        title: `Open card dispute · ${fmtMoneyFull(d.amount)}`,
        detail: `${d.fullName} (@${d.username}) — ${d.description}: ${d.reason}`,
        action: () => {
          void selectUserAndMaybeGo(d.userId, 'operations');
        },
      });
    }
    for (const u of users.filter((x) => x.status === 'suspended')) {
      list.push({
        id: `susp-${u.id}`,
        title: `Suspended profile · ${u.fullName}`,
        detail: `@${u.username} currently has API sign-in suspended.`,
        action: () => {
          void selectUserAndMaybeGo(u.id, 'users');
        },
      });
    }
    const pendingCount = globalTransactions.filter((tx) => tx.status === 'pending').length;
    if (pendingCount > 0) {
      list.push({
        id: 'pending-tx',
        title: `${pendingCount} pending ledger authorization${pendingCount === 1 ? '' : 's'}`,
        detail: 'Review or settle pending transactions in Ledger & statements.',
        action: () => setTab('transactions'),
      });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analytics, users, globalTransactions, messageThreads]);

  const unreadAlerts = alertsRead ? 0 : adminAlerts.length;

  // Global Chase Online search results across sections, customers, disputes, and transactions
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: {
      key: string;
      type: string;
      label: string;
      detail: string;
      action: () => void;
    }[] = [];

    for (const item of navItems) {
      if (item.label.toLowerCase().includes(q)) {
        results.push({
          key: `nav-${item.id}`,
          type: 'Section',
          label: item.label,
          detail: 'Admin Console tab',
          action: () => setTab(item.id),
        });
      }
    }

    for (const u of users) {
      if (`${u.fullName} ${u.username} ${u.email}`.toLowerCase().includes(q)) {
        results.push({
          key: `u-${u.id}`,
          type: 'Customer',
          label: `${u.fullName} (@${u.username})`,
          detail: `${u.accountCount} accounts · Deposits ${fmtMoneyFull(u.depositBalance)} · Credit ${u.creditScore ?? 'not enrolled'}`,
          action: () => void selectUserAndMaybeGo(u.id, 'users'),
        });
      }
      if (results.length >= 8) break;
    }

    for (const tx of globalTransactions) {
      if (`${tx.description} ${tx.category} ${tx.username} ${tx.accountName}`.toLowerCase().includes(q)) {
        results.push({
          key: `tx-${tx.id}`,
          type: 'Transaction',
          label: tx.description,
          detail: `${tx.fullName} · ${tx.accountName} · ${fmtMoneyFull(tx.amount)}`,
          action: () => void selectUserAndMaybeGo(tx.userId, 'transactions'),
        });
      }
      if (results.length >= 12) break;
    }

    return results.slice(0, 10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, users, globalTransactions]);

  const handleFooterAction = (actionId: string) => {
    const map: Record<string, AdminTab> = {
      'footer-accounts': 'accounts',
      'footer-pay': 'operations',
      'footer-statements': 'transactions',
      'footer-security': 'wealth',
      'footer-budgeting': 'overview',
      'footer-offers': 'wealth',
      'footer-advisors': 'wealth',
      'footer-locations': 'overview',
    };
    if (map[actionId]) {
      setTab(map[actionId]);
      return;
    }
    if (actionId === 'admin-login') return;
    onExit();
  };

  /* ------------------------- Unauthenticated Gate ------------------------- */

  if (!authenticated) {
    return (
      <div className="min-h-screen flex flex-col bg-white text-[#131313]">
        {/* Authentic Chase.com 3-Row Public Header */}
        <Header
          activeSegment={publicSegment}
          onSegmentChange={setPublicSegment}
          onAction={(actionId) => {
            if (actionId === 'admin-login') return;
            onExit();
          }}
          spanishMode={spanishMode}
          onToggleSpanish={() => setSpanishMode((s) => !s)}
          onFocusSignIn={() => undefined}
          user={null}
          onGoToDashboard={onExit}
          onSignOut={onExit}
        />

        {/* Authentic Chase Blue Sign-In Hero matching HeroSection.tsx */}
        <main className="flex-1 bg-gradient-to-r from-[#00468B] via-[#005EB8] to-[#08306B] py-12 px-4 sm:px-8">
          <div className="max-w-[1180px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Left Copy */}
            <div className="lg:col-span-7 text-white space-y-4">
              <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-[11.5px] font-bold uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4" />
                Chase Online · Operations Control
              </p>
              <h1 className="text-[32px] sm:text-[42px] font-light leading-tight tracking-tight">
                {t(
                  'Complete banking administration in one Chase Online workspace.',
                  'Administración bancaria completa en un solo espacio de Chase Online.'
                )}
              </h1>
              <p className="text-[15.5px] text-blue-100 max-w-[600px] leading-relaxed">
                {t(
                  'Manage customer profiles, checking & Sapphire cards, balance-reconciled ledgers, Zelle® & wire transfers, J.P. Morgan investments, Credit Journey®, and card dispute refunds — or preview any account live as the customer.',
                  'Administre perfiles de clientes, cuentas y tarjetas Sapphire, libros contables, transferencias Zelle® y cables, inversiones J.P. Morgan y Credit Journey®.'
                )}
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onExit}
                  className="inline-flex items-center gap-2 rounded-[4px] border border-white/60 bg-white/10 hover:bg-white/20 px-4 py-2.5 text-[13.5px] font-semibold text-white cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t('Back to Personal Banking Sign In', 'Volver a Banca Personal')}
                </button>
              </div>
            </div>

            {/* Right Authentic Chase Sign-In Card */}
            <div className="lg:col-span-5">
              <div className="bg-white rounded-[8px] shadow-[0_14px_40px_rgba(0,18,50,0.32)] p-6 sm:p-7 text-[#131313] max-w-[420px] lg:ml-auto">
                <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: LINE }}>
                  <div className="flex items-center gap-2">
                    <LockKeyhole className="w-4 h-4" style={{ color: BTN_BLUE }} />
                    <h2 className="text-[18px] font-semibold" style={{ color: INK }}>
                      {t('Administrator Sign In', 'Acceso de Administrador')}
                    </h2>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#EAF2FA]" style={{ color: BTN_BLUE }}>
                    /admin
                  </span>
                </div>

                {loginError && (
                  <p
                    role="alert"
                    className="mt-4 rounded-[4px] bg-[#FEF2F2] border border-[#F5C2C7] px-3 py-2 text-[12.5px] text-[#B42318]"
                  >
                    {loginError}
                  </p>
                )}

                <form className="mt-4 space-y-4" onSubmit={signIn}>
                  <label className="block">
                    <span className="block text-[12px] font-semibold mb-1" style={{ color: MUTED }}>
                      {t('Admin username', 'Usuario administrador')}
                    </span>
                    <input
                      autoComplete="username"
                      value={loginUser}
                      onChange={(e) => setLoginUser(e.target.value)}
                      required
                      className="w-full h-10 px-3 border border-[#8A929A] rounded-[4px] text-[14px] text-[#131313] focus:border-[#1A4488] outline-none"
                    />
                  </label>
                  <label className="block">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[12px] font-semibold" style={{ color: MUTED }}>
                        {t('Password', 'Contraseña')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        className="text-[12px] font-semibold hover:underline cursor-pointer"
                        style={{ color: BTN_BLUE }}
                      >
                        {showPass ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    <input
                      type={showPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={loginPass}
                      onChange={(e) => setLoginPass(e.target.value)}
                      required
                      className="w-full h-10 px-3 border border-[#8A929A] rounded-[4px] text-[14px] text-[#131313] focus:border-[#1A4488] outline-none"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-10 rounded-[4px] text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                    style={{ backgroundColor: BTN_BLUE }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = BTN_BLUE_HOVER)}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = BTN_BLUE)}
                  >
                    {busy && <Spinner size="sm" tone="white" />}
                    {busy ? 'Signing in…' : t('Sign in as administrator', 'Iniciar sesión')}
                  </button>
                </form>

              </div>
            </div>
          </div>
        </main>

        {/* Authentic Chase.com Public Footer */}
        <Footer
          variant="public"
          spanishMode={spanishMode}
          onAction={(actionId) => {
            if (actionId === 'admin-login') return;
            onExit();
          }}
          onHome={onExit}
        />
      </div>
    );
  }

  /* ------------- Authenticated Chase Online Shell (matches User Pages) ---- */

  const selectedUserDeposits = selectedUser
    ? selectedUser.accounts
        .filter((a) => ['checking', 'savings', 'cd'].includes(a.type))
        .reduce((s, a) => s + Number(a.balance || 0), 0)
    : 0;
  const selectedUserCards = selectedUser
    ? selectedUser.accounts
        .filter((a) => a.type === 'credit-card')
        .reduce((s, a) => s + Number(a.balance || 0), 0)
    : 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#131313]">
      {/* 1. Top Chase Online Utility Strip — identical to BankingDashboard.tsx */}
      <div className="bg-[#F4F5F6] border-b border-[#E4E6E8]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-8 h-[30px] flex items-center justify-between gap-3 text-[11.5px] text-[#5C5C5C]">
          <span className="hidden sm:inline-flex items-center gap-1.5 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1A4488]" />
            Chase Online Administration · Simulated Banking Environment
          </span>
          <div className="flex items-center gap-3 ml-auto">
            <button type="button" onClick={onExit} className="hover:underline cursor-pointer">
              {t('Chase.com', 'Chase.com')}
            </button>
            <span className="text-[#C9CDD1]">|</span>
            {selectedUser && !isReadOnly && (
              <>
                <button
                  type="button"
                  onClick={() => void impersonateById(selectedUser.id, selectedUser.fullName)}
                  className="hidden sm:inline font-semibold text-[#1A4488] hover:underline cursor-pointer"
                >
                  {t(`Preview ${selectedUser.fullName.split(' ')[0]}’s Banking`, `Ver banca de ${selectedUser.fullName.split(' ')[0]}`)}
                </button>
                <span className="hidden sm:inline text-[#C9CDD1]">|</span>
              </>
            )}
            <button type="button" onClick={() => setTab('audit')} className="hover:underline cursor-pointer">
              {t('Security & audit', 'Seguridad y auditoría')}
            </button>
            <span className="text-[#C9CDD1]">|</span>
            <button
              type="button"
              onClick={() => setSpanishMode((s) => !s)}
              className="hover:underline cursor-pointer"
            >
              {spanishMode ? 'English' : 'Español'}
            </button>
          </div>
        </div>
      </div>

      {/* 2. Authentic Chase Online Dark Navy Header (#081427) — identical to BankingDashboard.tsx */}
      <header style={{ backgroundColor: NAVY }} className="text-white sticky top-0 z-40 shadow-sm">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-8">
          <div className="h-[58px] flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setTab('overview')}
                aria-label="Chase Administration home"
                className="shrink-0 cursor-pointer"
              >
                <ChaseLogo variant="white" />
              </button>
              <span className="hidden sm:inline-block h-4 w-px bg-white/25" />
              <span className="hidden sm:inline-block text-[12px] font-semibold tracking-wide uppercase text-blue-200 truncate">
                {consoleLabel}
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-3.5">
              {/* Linked Admin → Personal Banking Switcher */}
              {linkedUserId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSwitchToCustomer()}
                  className="inline-flex items-center gap-1.5 rounded-[4px] bg-white/15 hover:bg-white/25 text-white text-[12px] font-semibold px-2.5 py-1.5 cursor-pointer"
                  title="Switch to your linked personal Chase banking view"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">My Banking</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setQuickSearchQuery('');
                  setQuickSearchOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/30 hover:bg-white/10 text-white text-[12px] font-semibold px-2.5 py-1.5 cursor-pointer"
                title="Quick search customers, accounts, or admins (Ctrl+K)"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Quick Jump</span>
                <kbd className="hidden lg:inline text-[10px] px-1 py-0.5 rounded bg-white/15 font-mono">⌘K</kbd>
              </button>

              {/* Support Contact — accessible for active limited admins to set their customer support email & phone */}
              {!isRootAdmin && !isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setHeaderSupportEmail(ownSupportContact.email || '');
                    setHeaderSupportPhone(ownSupportContact.phone || '');
                    setHeaderSupportOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/30 hover:bg-white/10 text-white text-[12px] font-semibold px-2.5 py-1.5 cursor-pointer"
                  title="Edit your customer support email & phone"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Support Contact</span>
                </button>
              )}

              {/* Change Own Password — accessible for all non-root admins & auditors */}
              {!isRootAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setHeaderCurPwd('');
                    setHeaderNextPwd('');
                    setHeaderOwnPwdOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-white/30 hover:bg-white/10 text-white text-[12px] font-semibold px-2.5 py-1.5 cursor-pointer"
                  title="Change your administrator password"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Password</span>
                </button>
              )}

              {/* Mobile hamburger */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
                className="lg:hidden p-2 hover:bg-white/10 rounded cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>

              {/* Global Search button (matches BankingDashboard) */}
              <button
                type="button"
                onClick={() => {
                  setSearchOpen((v) => !v);
                  setAlertsOpen(false);
                }}
                aria-label="Search customers, accounts, transactions, or sections"
                className="inline-flex items-center gap-2 px-2.5 py-1.5 hover:bg-white/10 rounded cursor-pointer text-[12.5px]"
              >
                <Search className="w-[17px] h-[17px]" />
                <span className="hidden xl:inline text-white/80">Search</span>
                <kbd className="hidden xl:inline rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-white/75">
                  ⌘K
                </kbd>
              </button>

              {/* Alerts Bell with Unread Badge (matches BankingDashboard) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setAlertsOpen((v) => !v);
                    setSearchOpen(false);
                  }}
                  aria-label={unreadAlerts ? `Alerts, ${unreadAlerts} unread` : 'Alerts'}
                  className="relative p-2 hover:bg-white/10 rounded cursor-pointer"
                >
                  <Bell className="w-[17px] h-[17px]" />
                  {unreadAlerts > 0 && (
                    <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-0.5 rounded-full bg-[#D92D20] text-white text-[9px] font-bold flex items-center justify-center">
                      {unreadAlerts}
                    </span>
                  )}
                </button>

                {alertsOpen && (
                  <div
                    className="absolute right-0 top-[42px] w-[min(380px,calc(100vw-32px))] bg-white text-[#131313] border rounded-[6px] shadow-[0_16px_40px_rgba(0,20,50,0.25)] z-50 overflow-hidden"
                    style={{ borderColor: LINE }}
                  >
                    <div
                      className="px-4 py-3 border-b flex items-center justify-between"
                      style={{ borderColor: LINE }}
                    >
                      <h2 className="text-[14px] font-semibold">Operational Alerts</h2>
                      {unreadAlerts > 0 && (
                        <button
                          type="button"
                          onClick={() => setAlertsRead(true)}
                          className="text-[12px] font-semibold hover:underline cursor-pointer"
                          style={{ color: BTN_BLUE }}
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    {adminAlerts.length === 0 ? (
                      <p className="px-4 py-5 text-[13px]" style={{ color: MUTED }}>
                        No open disputes or risk alerts right now.
                      </p>
                    ) : (
                      <ul className="max-h-[340px] overflow-y-auto">
                        {adminAlerts.map((alert) => (
                          <li key={alert.id} className="border-b last:border-b-0" style={{ borderColor: LINE }}>
                            <button
                              type="button"
                              onClick={() => {
                                setAlertsOpen(false);
                                alert.action();
                              }}
                              className="w-full px-4 py-3 text-left hover:bg-[#F7FAFD] cursor-pointer"
                            >
                              <span className="block text-[13px] font-semibold" style={{ color: INK }}>
                                {alert.title}
                              </span>
                              <span className="block mt-0.5 text-[12px] leading-relaxed" style={{ color: MUTED }}>
                                {alert.detail}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <span className="hidden md:inline text-[12.5px] text-white/85">
                {t('Welcome', 'Bienvenido')}, {adminName.split(' ')[0]}
              </span>

              <button
                type="button"
                onClick={() => void signOut()}
                className="border border-white/45 hover:bg-white/10 text-white text-[12.5px] font-semibold px-3.5 py-1.5 rounded-[4px] cursor-pointer"
              >
                {t('Sign out', 'Cerrar sesión')}
              </button>
            </div>
          </div>

          {/* Primary Horizontal Navigation Row — identical to BankingDashboard.tsx */}
          <nav
            aria-label="Admin sections"
            className="hidden lg:flex items-center gap-0.5 -mb-px overflow-x-auto scrollbar-none"
          >
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3.5 py-3 text-[13px] whitespace-nowrap border-b-[3px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'border-white text-white font-semibold'
                      : 'border-transparent text-white/75 hover:text-white'
                  }`}
                >
                  <span>{spanishMode ? item.esLabel : item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10.5px] font-bold tabular-nums ${
                        item.id === 'operations'
                          ? 'bg-[#F79009] text-white'
                          : active
                          ? 'bg-white/25 text-white'
                          : 'bg-white/12 text-white/85'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Mobile Nav Dropdown */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-white/15 px-4 py-3 space-y-1" style={{ backgroundColor: NAVY }}>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded text-left text-[13.5px] ${
                  tab === item.id ? 'bg-white/15 font-semibold text-white' : 'text-white/80'
                }`}
              >
                <span>{spanishMode ? item.esLabel : item.label}</span>
                {item.badge !== undefined && (
                  <span className="px-2 py-0.5 rounded-full bg-white/15 text-[11px]">{item.badge}</span>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Expandable Global Search Drawer — identical to BankingDashboard.tsx */}
        {searchOpen && (
          <div className="border-t border-white/15" style={{ backgroundColor: NAVY }}>
            <div className="max-w-[1380px] mx-auto px-4 sm:px-8 py-3">
              <div className="relative max-w-[740px]" role="search">
                <Search className="w-4 h-4 text-[#5C5C5C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchResults[0]) {
                      e.preventDefault();
                      const top = searchResults[0];
                      setSearchOpen(false);
                      setSearchQuery('');
                      top.action();
                    }
                    if (e.key === 'Escape') setSearchOpen(false);
                  }}
                  placeholder="Search customers (@username, email), transactions, accounts, or admin sections…"
                  className="w-full h-11 pl-10 pr-10 rounded-[4px] bg-white text-[#131313] text-[14px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                  aria-label="Close search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#5C5C5C] hover:text-[#131313] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {searchQuery.trim() && (
                <div className="mt-2 max-w-[740px] bg-white rounded-[6px] overflow-hidden shadow-[0_16px_40px_rgba(0,20,50,0.25)]">
                  {searchResults.length === 0 ? (
                    <p className="px-4 py-4 text-[13px]" style={{ color: MUTED }}>
                      No matches for “{searchQuery}”.
                    </p>
                  ) : (
                    <ul>
                      {searchResults.map((res) => (
                        <li key={res.key} className="border-b last:border-b-0" style={{ borderColor: LINE }}>
                          <button
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchQuery('');
                              res.action();
                            }}
                            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F7FAFD] cursor-pointer"
                          >
                            <span className="min-w-0">
                              <span className="block text-[13px] font-semibold text-[#131313] truncate">
                                {res.label}
                              </span>
                              <span className="block text-[11.5px] text-[#5C5C5C] truncate">
                                {res.detail}
                              </span>
                            </span>
                            <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#EAF2FA] text-[#1A4488]">
                              {res.type}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* 3. Active Customer Context & Quick Banking Actions Sub-Bar */}
      <div className="bg-white border-b" style={{ borderColor: LINE }}>
        <div className="max-w-[1380px] mx-auto px-4 sm:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C5C5C]">
              Active Customer:
            </span>
            <SelectInput
              aria-label="Active test customer"
              value={selectedUser?.id || ''}
              onChange={(e) => e.target.value && void selectUserAndMaybeGo(e.target.value)}
              className="min-w-[230px] h-9 text-[13px] font-semibold"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} (@{u.username}) {u.status === 'suspended' ? '· SUSPENDED' : ''}
                </option>
              ))}
            </SelectInput>

            {selectedUser && (
              <div className="hidden xl:flex items-center gap-4 pl-2 text-[12px] text-[#5C5C5C]">
                <span className="inline-flex items-center gap-1.5">
                  <Avatar name={selectedUser.fullName} size={22} />
                  <Badge tone={selectedUser.status === 'suspended' ? 'error' : 'success'}>
                    {selectedUser.status || 'active'}
                  </Badge>
                </span>
                <span>
                  Deposits: <strong className="text-[#131313]">{fmtMoneyFull(selectedUserDeposits)}</strong>
                </span>
                <span>
                  Card Bal: <strong className="text-[#131313]">{fmtMoneyFull(selectedUserCards)}</strong>
                </span>
                <span>
                  Credit Score:{' '}
                  <strong className="text-[#1A4488]">
                    {selectedUser.credit?.enrolled && selectedUser.credit.score
                      ? selectedUser.credit.score
                      : 'Not enrolled'}
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isReadOnly && selectedUser && selectedUser.accounts.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setQuickAcctId(selectedUser.accounts[0]?.id || '');
                  setQuickAdjustOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-[4px] border bg-white hover:bg-[#F2F6FB] px-3 py-1.5 text-[12px] font-semibold cursor-pointer"
                style={{ borderColor: BTN_BLUE, color: BTN_BLUE }}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                {canOverdraft ? 'Deposit / Overdraft Balance' : 'Deposit / Adjust Balance'}
              </button>
            )}

            {!isReadOnly && selectedUser && effectivePermissions.generateActivity && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setTab('users');
                  setHistoryFocusSignal((n) => n + 1);
                }}
                title="Generate realistic ledger history for this customer"
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#D0D5DD] bg-white hover:bg-gray-50 px-2.5 py-1.5 text-[12px] font-medium text-[#344054] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate history
              </button>
            )}

            {!isReadOnly && selectedUser && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void impersonateById(selectedUser.id, selectedUser.fullName)}
                className="inline-flex items-center gap-1.5 rounded-[4px] text-white px-3.5 py-1.5 text-[12px] font-semibold cursor-pointer transition-colors"
                style={{ backgroundColor: BTN_BLUE }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = BTN_BLUE_HOVER)}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = BTN_BLUE)}
              >
                <Eye className="w-3.5 h-3.5" />
                View as Customer
              </button>
            )}

            {!isReadOnly && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setTab('users')}
                title="Create or manage customers"
                className="inline-flex items-center gap-1 rounded-[4px] border border-[#D0D5DD] bg-white hover:bg-gray-50 px-2.5 py-1.5 text-[12px] font-medium text-[#344054] cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Customers</span>
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                loadData()
                  .then(() => notify('info', 'Simulator metrics & ledgers refreshed.'))
                  .catch((e) => notify('error', e.message))
              }
              className="inline-flex items-center gap-1 rounded-[4px] border border-[#D0D5DD] bg-white hover:bg-gray-50 px-2.5 py-1.5 text-[12px] font-medium text-[#344054] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Auditor Read-Only Banner */}
      {isReadOnly && (
        <div className="bg-[#EAF2FA] border-b border-[#CFE0F0]">
          <div className="max-w-[1380px] mx-auto px-4 sm:px-8 py-2 text-[12px] text-[#1A4488] flex items-center gap-2">
            <LockKeyhole className="w-3.5 h-3.5 shrink-0" />
            Read-only auditor access: inspection, global search, and CSV exports are enabled; state-changing mutations are blocked by the server.
          </div>
        </div>
      )}

      {/* 4. Main Workspace Container */}
      <main className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-8 py-6">
        {tab === 'overview' && (
          isSuperAdmin || isReadOnly ? (
          <OverviewTab
            metrics={metrics}
            analytics={analytics}
            range={range}
            onRangeChange={handleRangeChange}
            users={users}
            globalTransactions={globalTransactions}
            audit={audit}
            isReadOnly={isReadOnly}
            busy={busy}
            onNavigate={setTab}
            onSelectUser={(id, nextTab) => void selectUserAndMaybeGo(id, nextTab)}
            onImpersonateById={(id, name) => void impersonateById(id, name)}
            onOpenHistoryGenerator={(id) => {
              void selectUserAndMaybeGo(id, 'users').then(() => setHistoryFocusSignal((n) => n + 1));
            }}
          />
          ) : (
          <DeskOverview
            users={users}
            threads={messageThreads}
            ownSupportContact={ownSupportContact}
            away={ownAway}
            onOpenChat={(id) => void selectUserAndMaybeGo(id, 'messages')}
            onOpenCustomers={() => setTab('users')}
            onOpenMessages={() => setTab('messages')}
          />
          )
        )}

        {tab === 'users' && (
          <UsersTab
            users={users}
            adminAccounts={adminAccounts}
            selectedUser={selectedUser}
            userJson={userJson}
            onChangeUserJson={setUserJson}
            isReadOnly={isReadOnly}
            busy={busy}
            onSelectUser={(id) => void selectUserAndMaybeGo(id)}
            superAccess={superAccess}
            isLinkedAdmin={adminAccounts.some(a => a.linkedUserId === selectedUser?.id)}
            ownerFilter={ownerFilter}
            onOwnerFilterChange={setOwnerFilter}
            onPromote={handlePromote}
            onRevokeLinkedAdmin={handleRevokeLinkedAdmin}
            onAssignOwner={handleAssignOwner}
            canCreateUsers={effectivePermissions.createUsers}
            canGenerateActivity={effectivePermissions.generateActivity}
            focusGeneratorSignal={historyFocusSignal}
            capabilities={effectiveCapabilities}
            onCreateUser={handleCreateUser}
            onBulkUsers={handleBulkUsers}
            onSaveUserObject={handleSaveUserObject}
            onSaveRawJson={handleSaveRawJson}
            onToggleUserStatus={handleToggleUserStatus}
            onDeleteUser={handleDeleteUser}
            onRevokeSessions={handleRevokeSessions}
            onResetUserPassword={handleResetUserPassword}
            onGenerateHistory={handleGenerateHistory}
            onImpersonate={() =>
              selectedUser && void impersonateById(selectedUser.id, selectedUser.fullName)
            }
            onNavigate={setTab}
          />
        )}

        {tab === 'accounts' && (
          <AccountsTab
            users={users}
            selectedUser={selectedUser}
            isReadOnly={isReadOnly || !effectiveCapabilities.manageAccounts}
            canOverdraft={canOverdraft}
            busy={busy}
            onSelectUser={(id) => void selectUserAndMaybeGo(id)}
            onCreateAccount={handleCreateAccount}
            onSaveAccount={handleSaveAccount}
            onDeleteAccount={handleDeleteAccount}
            onBulkAccounts={handleBulkAccounts}
            onCreateLedgerEntry={handleCreateLedgerEntry}
            onOverdraftAccount={canOverdraft ? handleOverdraftAccount : undefined}
          />
        )}

        {tab === 'transactions' && (
          <LedgerTab
            users={users}
            selectedUser={selectedUser}
            globalTransactions={globalTransactions}
            isReadOnly={isReadOnly || !effectiveCapabilities.editLedger}
            busy={busy}
            onSelectUser={(id) => void selectUserAndMaybeGo(id)}
            onCreateLedgerEntry={handleCreateLedgerEntry}
            onUpdateLedgerEntry={handleUpdateLedgerEntry}
            onDeleteLedgerEntry={handleDeleteLedgerEntry}
          />
        )}

        {tab === 'operations' && (
          <OperationsTab
            users={users}
            selectedUser={selectedUser}
            globalDisputes={analytics?.disputes || []}
            isReadOnly={isReadOnly}
            canRunBatchEngines={canRunBatchEngines}
            canOverdraft={canOverdraft}
            busy={busy}
            linkedCheckingAccounts={linkedCheckingAccounts}
            onSendFromChecking={linkedCheckingAccounts.length > 0 ? handleSendFromLinkedChecking : undefined}
            onSelectUser={(id) => void selectUserAndMaybeGo(id)}
            onTransfer={handleAdminTransfer}
            onCreatePayee={handleCreatePayee}
            onUpdatePayee={handleUpdatePayee}
            onDeletePayee={handleDeletePayee}
            onCreateSchedule={handleCreateSchedule}
            onUpdateSchedule={handleUpdateSchedule}
            onDeleteSchedule={handleDeleteSchedule}
            onOpenDispute={handleOpenDispute}
            onSetDisputeStatus={handleSetDisputeStatus}
            onIssueRefund={handleIssueRefund}
            onCreateLedgerEntry={handleCreateLedgerEntry}
            onProcessScheduled={canRunBatchEngines ? handleProcessScheduled : undefined}
            onRunMonthEndClose={canRunBatchEngines ? handleRunMonthEndClose : undefined}
          />
        )}

        {tab === 'wealth' && (
          <WealthCreditTab
            users={users}
            selectedUser={selectedUser}
            isReadOnly={isReadOnly || !effectiveCapabilities.manageCustomerAccess}
            canOverdraft={canOverdraft}
            busy={busy}
            onSelectUser={(id) => void selectUserAndMaybeGo(id)}
            onSaveUserObject={handleSaveUserObject}
          />
        )}

        {tab === 'messages' && (
          <MessagesSupportTab
            token={token}
            users={users}
            selectedUser={selectedUser}
            threads={messageThreads}
            readOnly={isReadOnly}
            isSuperAdmin={isSuperAdmin}
            canAssignOwners={canAssignOwners}
            canEditSupportContact={!isRootAdmin && !isReadOnly}
            ownSupportContact={ownSupportContact}
            ownAway={ownAway}
            ownCoverageAdminId={ownCoverageAdminId}
            coverageOptions={coverageOptions}
            admins={adminAccounts}
            ownLinkedUserId={linkedUserId}
            onRefresh={() => loadData()}
            onSaveSupportContact={handleUpdateOwnSupportContact}
            onSaveCoverage={handleSaveCoverage}
            onSelectUser={(id) => void selectUserAndMaybeGo(id)}
            canSendMessages={effectivePermissions.sendMessages}
            onSendAdvisorMessage={handleSendAdvisorMessage}
            onMarkThreadRead={handleMarkThreadRead}
            onUpdateAccountNotice={handleUpdateAccountNotice}
          />
        )}

        {tab === 'audit' && (
          <AuditTrailTab
            audit={audit}
            canFullAudit={canSeeFullAudit}
            integrity={auditIntegrity}
            stats={auditStats}
            onRefresh={async () => {
              await loadData(token, range);
            }}
            busy={busy}
          />
        )}

        {tab === 'settings' && canSeeSettings && (
          <SettingsTab
            settings={simulatorSettings}
            onChangeSettings={setSimulatorSettings}
            onSaveSettings={handleSaveSettings}
            superAccess={superAccess}
            adminAccounts={adminAccounts}
            users={users}
            currentAdminUsername={currentAdminUsername}
            isReadOnly={isReadOnly}
            busy={busy}
            system={analytics?.system}
            onCreateAdmin={handleCreateAdmin}
            onUpdateAdmin={handleUpdateAdmin}
            onDeleteAdmin={handleDeleteAdmin}
            onLinkCustomer={handleLinkCustomer}
            onReassignCustomers={handleReassignCustomers}
            onInspectAdminCustomers={(adminId) => {
              setOwnerFilter(adminId);
              setTab('users');
            }}
            onOpenLinkedCustomer={(userId) => {
              setOwnerFilter('all');
              void selectUserAndMaybeGo(userId, 'users');
            }}
            onChangeOwnPassword={handleChangeOwnPassword}
            onRevokeSuperAdminSessions={handleRevokeSuperAdminSessions}
            onDownloadBackup={handleDownloadBackup}
            onRestoreBackup={handleRestoreBackup}
            onResetSimulator={handleResetSimulator}
          />
        )}
      </main>

      {/* Change Own Administrator Password Modal (header action for limited admins & auditors) */}
      <Modal
        open={headerOwnPwdOpen}
        onClose={() => setHeaderOwnPwdOpen(false)}
        title="Change My Administrator Password"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setHeaderOwnPwdOpen(false)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy || headerNextPwd.length < 10 || !headerCurPwd}
              onClick={async () => {
                const ok = await handleChangeOwnPassword(headerCurPwd, headerNextPwd);
                if (ok) {
                  setHeaderOwnPwdOpen(false);
                  setHeaderCurPwd('');
                  setHeaderNextPwd('');
                }
              }}
            >
              Update Password
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          {linkedUserId && (
            <p className="text-xs text-blue-700 dark:text-blue-300">
              Your account is linked to a personal Chase banking profile. Changing your password updates both views and signs out all active sessions.
            </p>
          )}
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">Current Password</span>
            <TextInput
              type="password"
              value={headerCurPwd}
              onChange={(e) => setHeaderCurPwd(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">New Password (minimum 10 characters)</span>
            <TextInput
              type="password"
              value={headerNextPwd}
              onChange={(e) => setHeaderNextPwd(e.target.value)}
            />
          </label>
        </div>
      </Modal>

      {/* Global Quick Search Modal (Ctrl/Cmd + K) */}
      <Modal
        open={quickSearchOpen}
        onClose={() => setQuickSearchOpen(false)}
        title="Quick Jump — Customers, Accounts & Admins"
      >
        <div className="space-y-3">
          <TextInput
            autoFocus
            value={quickSearchQuery}
            onChange={(e) => setQuickSearchQuery(e.target.value)}
            placeholder="Search by name, @username, email, phone, account mask, or routing/account #..."
          />
          <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
            {(() => {
              const q = quickSearchQuery.trim().toLowerCase();
              const matchedUsers = users.filter((u) => {
                if (!q) return true;
                return (
                  u.fullName.toLowerCase().includes(q) ||
                  u.username.toLowerCase().includes(q) ||
                  (u.email || '').toLowerCase().includes(q)
                );
              }).slice(0, 12);

              if (matchedUsers.length === 0) {
                return (
                  <p className="p-4 text-xs text-gray-500 text-center">No matching customers.</p>
                );
              }
              return matchedUsers.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    void selectUserAndMaybeGo(u.id, 'users');
                    setQuickSearchOpen(false);
                  }}
                  className="w-full text-left px-3 py-2.5 hover:bg-gray-50 dark:hover:bg-white/[0.04] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div>
                    <p className="text-xs font-semibold text-gray-900 dark:text-white">
                      {u.fullName} <span className="text-gray-400 font-normal">@{u.username}</span>
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {u.email} · {u.accountCount} accounts
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#005EB8]">Open →</span>
                </button>
              ));
            })()}
          </div>
        </div>
      </Modal>

      {/* Header Support Contact Modal (for Limited Admins) */}
      <Modal
        open={headerSupportOpen}
        onClose={() => setHeaderSupportOpen(false)}
        title="My Customer Support Contact"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setHeaderSupportOpen(false)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy || !headerSupportEmail.trim() || !headerSupportPhone.trim()}
              onClick={async () => {
                const ok = await handleUpdateOwnSupportContact(
                  headerSupportEmail,
                  headerSupportPhone
                );
                if (ok) setHeaderSupportOpen(false);
              }}
            >
              Save Support Contact
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-gray-600 dark:text-gray-300">
            Customers assigned to your account see this support email and phone number inside their Chase Message Center.
          </p>
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">Support Email</span>
            <TextInput
              type="email"
              value={headerSupportEmail}
              onChange={(e) => setHeaderSupportEmail(e.target.value)}
              placeholder="support@example.com"
            />
          </label>
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">Support Phone</span>
            <TextInput
              type="tel"
              value={headerSupportPhone}
              onChange={(e) => setHeaderSupportPhone(e.target.value)}
              placeholder="(305) 555-0192"
            />
          </label>
        </div>
      </Modal>

      {/* Quick Deposit / Adjust / Overdraft Customer Balance Modal (available from sub-bar on every tab) */}
      <Modal
        open={quickAdjustOpen}
        onClose={() => setQuickAdjustOpen(false)}
        title={`${canOverdraft ? 'Deposit, Adjust, or Overdraft Balance' : 'Deposit or Adjust Balance'} — ${selectedUser?.fullName || ''}`}
        footer={
          <>
            <Btn variant="secondary" onClick={() => setQuickAdjustOpen(false)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy || !quickAcctId || quickAmt.trim() === '' || !Number.isFinite(Number(quickAmt))}
              onClick={async () => {
                if (!selectedUser || !quickAcctId) return;
                const acct = selectedUser.accounts.find((a) => a.id === quickAcctId);
                if (!acct) return;
                if (quickDir === 'overdraft-set') {
                  const targetBal = Number(quickAmt);
                  if (!Number.isFinite(targetBal)) return;
                  const ok = await handleOverdraftAccount({
                    userId: selectedUser.id,
                    accountId: acct.id,
                    targetBalance: targetBal,
                    recordTransaction: quickRecordTx,
                    description: quickMemo.trim() || (targetBal < 0 ? 'Overdraft balance adjustment' : 'Balance adjustment'),
                    category: 'Adjustment',
                    date: inputDate(0),
                    status: 'posted',
                  });
                  if (ok) setQuickAdjustOpen(false);
                  return;
                }
                const raw = Math.abs(Number(quickAmt) || 0);
                if (raw <= 0) return;
                const isDebt =
                  acct.type === 'credit-card' ||
                  acct.type === 'auto-loan' ||
                  acct.type === 'mortgage';
                const signed = isDebt
                  ? quickDir === 'credit'
                    ? -raw
                    : raw
                  : quickDir === 'credit'
                    ? raw
                    : -raw;
                const ok = await handleCreateLedgerEntry({
                  userId: selectedUser.id,
                  accountId: acct.id,
                  description: quickMemo.trim() || 'Balance adjustment',
                  amount: signed,
                  category: quickDir === 'credit' ? 'Income' : 'Bills',
                  date: inputDate(0),
                  status: 'posted',
                });
                if (ok) setQuickAdjustOpen(false);
              }}
            >
              <Check className="w-3.5 h-3.5" />{' '}
              {quickDir === 'overdraft-set' ? 'Apply Target Balance' : 'Post & Reconcile Balance'}
            </Btn>
          </>
        }
      >
        {selectedUser && (() => {
          const activeQuickAcct = selectedUser.accounts.find((a) => a.id === quickAcctId) || selectedUser.accounts[0];
          const curBal = Number(activeQuickAcct?.balance || 0);
          const parsedAmt = Number(quickAmt);
          const isDebt =
            activeQuickAcct?.type === 'credit-card' ||
            activeQuickAcct?.type === 'auto-loan' ||
            activeQuickAcct?.type === 'mortgage';
          const previewBal = !Number.isFinite(parsedAmt)
            ? curBal
            : quickDir === 'overdraft-set'
              ? parsedAmt
              : isDebt
                ? quickDir === 'credit'
                  ? curBal - Math.abs(parsedAmt)
                  : curBal + Math.abs(parsedAmt)
                : quickDir === 'credit'
                  ? curBal + Math.abs(parsedAmt)
                  : curBal - Math.abs(parsedAmt);
          const willOverdraft =
            activeQuickAcct &&
            ['checking', 'savings', 'cd'].includes(activeQuickAcct.type) &&
            previewBal < 0;

          return (
            <div className="space-y-3">
              <label className="block">
                <span className="block text-[11.5px] font-semibold text-gray-700 mb-1">
                  Target Account
                </span>
                <SelectInput
                  value={quickAcctId}
                  onChange={(e) => setQuickAcctId(e.target.value)}
                  className="w-full"
                >
                  {selectedUser.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} (•••• {a.mask}) — {fmtMoneyFull(a.balance)}
                    </option>
                  ))}
                </SelectInput>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-[11.5px] font-semibold text-gray-700 mb-1">
                    Adjustment Type
                  </span>
                  <SelectInput
                    value={quickDir}
                    onChange={(e) => {
                      const next = e.target.value as 'credit' | 'debit' | 'overdraft-set';
                      setQuickDir(next);
                      if (next === 'credit') {
                        setQuickMemo('Direct Deposit — Payroll Credit');
                        if (Number(quickAmt) < 0) setQuickAmt(String(Math.abs(Number(quickAmt))));
                      } else if (next === 'debit') {
                        setQuickMemo('Account Debit Adjustment');
                        if (Number(quickAmt) < 0) setQuickAmt(String(Math.abs(Number(quickAmt))));
                      } else {
                        setQuickMemo('Overdraft balance adjustment');
                        const currentVal = Number(quickAmt);
                        if (Number.isFinite(currentVal) && currentVal > 0) {
                          setQuickAmt(String(-currentVal));
                        }
                      }
                    }}
                    className="w-full"
                  >
                    <option value="credit">Deposit / Credit Funds (+)</option>
                    <option value="debit">
                      {canOverdraft ? 'Withdrawal / Overdraft Debit (−)' : 'Withdrawal / Charge (−)'}
                    </option>
                    {canOverdraft && (
                      <option value="overdraft-set">Overdraft / Set Exact Balance (=)</option>
                    )}
                  </SelectInput>
                </label>
                <label className="block">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11.5px] font-semibold text-gray-700">
                      {quickDir === 'overdraft-set' ? 'Target Balance ($)' : 'Amount ($)'}
                    </span>
                    {quickDir === 'overdraft-set' && (
                      <button
                        type="button"
                        onClick={() => {
                          const v = Number(quickAmt);
                          if (Number.isFinite(v) && v !== 0) setQuickAmt(String(-Math.abs(v)));
                          else setQuickAmt('-1000');
                        }}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Set negative (−)
                      </button>
                    )}
                  </div>
                  <TextInput
                    type="number"
                    min={quickDir === 'overdraft-set' ? undefined : '0.01'}
                    step="0.01"
                    placeholder={quickDir === 'overdraft-set' ? '-25000.00' : '1000.00'}
                    value={quickAmt}
                    onChange={(e) => setQuickAmt(e.target.value)}
                  />
                </label>
              </div>
              {quickDir === 'overdraft-set' && (
                <label className="inline-flex items-center gap-2 text-[12px] text-gray-700 cursor-pointer">
                  <Checkbox
                    checked={quickRecordTx}
                    onChange={(e) => setQuickRecordTx(e.target.checked)}
                  />
                  Record reconciling ledger entry on statement
                </label>
              )}
              {(quickDir !== 'overdraft-set' || quickRecordTx) && (
                <label className="block">
                  <span className="block text-[11.5px] font-semibold text-gray-700 mb-1">
                    Statement Description / Memo
                  </span>
                  <TextInput
                    value={quickMemo}
                    onChange={(e) => setQuickMemo(e.target.value)}
                  />
                </label>
              )}
              {activeQuickAcct && quickAmt.trim() !== '' && Number.isFinite(parsedAmt) && (
                <div
                  className={`rounded-lg border px-3 py-2 text-[12px] flex items-center justify-between ${
                    willOverdraft
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-gray-50 border-gray-200 text-gray-700'
                  }`}
                >
                  <span>
                    Balance preview: <strong>{fmtMoneyFull(curBal)}</strong> →{' '}
                    <strong>{fmtMoneyFull(previewBal)}</strong>
                  </span>
                  {willOverdraft && <Badge tone="error">Overdraft</Badge>}
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* 5. Authentic Chase Online Dashboard Footer — identical to BankingDashboard.tsx */}
      <Footer
        variant="dashboard"
        userLabel={adminName}
        spanishMode={spanishMode}
        onAction={handleFooterAction}
        onHome={() => setTab('overview')}
      />

      <ToastStack />
    </div>
  );
};

export default AdminPage;
