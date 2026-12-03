/* -------------------------------------------------------------------------- */
/* Admin Console — Accounts Portfolio CRUD & Global/Customer Ledger Studio    */
/* -------------------------------------------------------------------------- */
import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CreditCard,
  Download,
  Lock,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  WalletCards,
} from 'lucide-react';
import type { AccountType, User } from '../../banking/store';
import { StatementModal } from '../StatementModal';
import {
  ChaseCardImage,
  ChaseIcon,
  RetirementPlanLogo,
  cardProductFor,
  iconForAccountType,
} from '../ChaseAssets';
import {
  Badge,
  Btn,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  ExportBtn,
  Modal,
  Pagination,
  SelectInput,
  TableShell,
  Td,
  TextInput,
  Th,
  downloadCsv,
  fmtDateShort,
  fmtMoneyFull,
  fmtSignedMoney,
} from './ui';
import { AdminUserRow, GlobalTransaction, inputDate } from './types';

/* ============================== 1. ACCOUNTS TAB ============================ */

const ACCOUNT_NAME_PRESETS: Record<AccountType, string[]> = {
  checking: [
    'Chase Total Checking®',
    'Chase Secure Banking℠',
    'Chase Premier Plus Checking℠',
    'Chase Sapphire℠ Banking',
    'Chase Private Client Checking℠',
    'Chase College Checking℠',
    'Chase High School Checking℠',
    'Chase Business Complete Checking℠',
    'Chase Performance Business Checking®',
    'Chase Platinum Business Checking℠',
  ],
  savings: [
    'Chase Savings℠',
    'Chase Premier Savings℠',
    'Chase Business Total Savings℠',
  ],
  cd: [
    'Chase Certificate of Deposit (CD)',
    'Chase Relationship CD',
  ],
  '401k': [
    'Chase 401(k) Plan',
    'Chase 401(k) Roth',
    'Chase Business 401(k)',
    'Chase Retirement 401(k)',
  ],
  'credit-card': [
    'Chase Sapphire Preferred®',
    'Chase Sapphire Reserve®',
    'Chase Freedom Unlimited®',
    'Chase Freedom Flex℠',
    'Chase Slate Edge℠',
    'Ink Business Cash®',
    'Ink Business Preferred®',
    'Ink Business Unlimited®',
  ],
  'auto-loan': [
    'Chase Auto Finance',
    'Chase Auto Refinance',
  ],
  mortgage: [
    'Chase Home Lending Mortgage',
    'Chase Jumbo Mortgage',
    'Chase FHA / VA Mortgage',
  ],
};

/** Preset 401(k) plan sponsors offered in the account studio (alphabetical). */
const EMPLOYER_PRESETS = [
  'Accenture',
  'Adobe',
  'Alphabet (Google)',
  'Amazon',
  'American Express',
  'Apple',
  'AT&T',
  'Bank of America',
  'Boeing',
  'Capital One',
  'Chevron',
  'Cisco',
  'Citi',
  'Coca-Cola',
  'Comcast',
  'Costco Wholesale',
  'CVS Health',
  'Deloitte',
  'Delta Air Lines',
  'ExxonMobil',
  'FedEx',
  'Ford Motor Company',
  'General Motors',
  'Goldman Sachs',
  'The Home Depot',
  'IBM',
  'Intel',
  'Johnson & Johnson',
  'JPMorgan Chase & Co.',
  'Kroger',
  'Lockheed Martin',
  "Lowe's",
  'Marriott International',
  "McDonald's",
  'Meta',
  'Microsoft',
  'Morgan Stanley',
  'Netflix',
  'Nike',
  'NVIDIA',
  'Oracle',
  'PepsiCo',
  'Pfizer',
  'Procter & Gamble',
  'Salesforce',
  'Starbucks',
  'Target',
  'Tesla',
  'T-Mobile US',
  'United Airlines',
  'UnitedHealth Group',
  'UPS',
  'Verizon',
  'Walgreens Boots Alliance',
  'Walmart',
  'The Walt Disney Company',
  'Wells Fargo',
];

export interface AccountPatchPayload {
  name: string;
  nickname?: string;
  mask?: string;
  employer?: string;
  deferralPct?: number | null;
  matchPct?: number | null;
  vestingPct?: number | null;
  feePct?: number | null;
  loanApr?: number | null;
  beneficiaryName?: string;
  beneficiaryRelationship?: string;
  routingNumber?: string;
  accountNumber?: string;
  balance: number;
  creditLimit: number | null;
  statementBalance?: number | null;
  apr?: number;
  monthlyPayment?: number;
  rewardsPoints?: number;
  openedDate?: string;
  replacedAt?: string;
  locked: boolean;
  autopay: boolean;
  isPrimary?: boolean;
  favorite?: boolean;
  hidden?: boolean;
}

interface AccountsProps {
  users: AdminUserRow[];
  selectedUser: User | null;
  isReadOnly: boolean;
  /** Super Administrator overdraft authority (root, full delegate, or the overdraft privilege). */
  canOverdraft?: boolean;
  busy: boolean;
  onSelectUser: (id: string) => void;
  onCreateAccount: (payload: {
    type: AccountType;
    name: string;
    balance: number;
    creditLimit?: number;
    openedDate?: string;
    routingNumber?: string;
    accountNumber?: string;
    employer?: string;
    deferralPct?: number;
    matchPct?: number;
    vestingPct?: number;
  }) => Promise<boolean>;
  onSaveAccount: (accountId: string, patch: AccountPatchPayload) => Promise<void>;
  onDeleteAccount: (accountId: string) => Promise<void>;
  onBulkAccounts: (
    accountIds: string[],
    action: 'lock' | 'unlock' | 'delete',
    confirmText?: string
  ) => Promise<boolean>;
  onCreateLedgerEntry: (payload: {
    userId: string;
    accountId: string;
    description: string;
    amount: number;
    category: string;
    date: string;
    status: 'posted' | 'pending';
  }) => Promise<boolean>;
  onOverdraftAccount?: (payload: {
    userId: string;
    accountId: string;
    targetBalance?: number;
    amount?: number;
    recordTransaction?: boolean;
    description?: string;
    category?: string;
    date?: string;
    status?: 'posted' | 'pending';
  }) => Promise<boolean>;
}

interface AccountDraft {
  name: string;
  nickname: string;
  employer: string;
  deferralPct: string;
  matchPct: string;
  vestingPct: string;
  feePct: string;
  loanApr: string;
  beneficiaryName: string;
  beneficiaryRelationship: string;
  mask: string;
  routingNumber: string;
  accountNumber: string;
  balance: string;
  creditLimit: string;
  statementBalance: string;
  apr: string;
  monthlyPayment: string;
  rewardsPoints: string;
  openedDate: string;
  locked: boolean;
  autopay: boolean;
  isPrimary: boolean;
  favorite: boolean;
  hidden: boolean;
}

export const AccountsTab: React.FC<AccountsProps> = ({
  users,
  selectedUser,
  isReadOnly,
  canOverdraft = false,
  busy,
  onSelectUser,
  onCreateAccount,
  onSaveAccount,
  onDeleteAccount,
  onBulkAccounts,
  onCreateLedgerEntry,
  onOverdraftAccount,
}) => {
  const [newType, setNewType] = useState<AccountType>('checking');
  const [newName, setNewName] = useState(ACCOUNT_NAME_PRESETS.checking[0]);
  const [useCustomName, setUseCustomName] = useState(false);
  const [newBalance, setNewBalance] = useState('');
  const [newLimit, setNewLimit] = useState('');
  const [newOpenedDate, setNewOpenedDate] = useState(inputDate(0));
  const [newRoutingNumber, setNewRoutingNumber] = useState('');
  const [newAccountNumber, setNewAccountNumber] = useState('');
  const [newEmployer, setNewEmployer] = useState('');
  const [useCustomEmployer, setUseCustomEmployer] = useState(false);
  const [customEmployerIds, setCustomEmployerIds] = useState<Record<string, boolean>>({});
  const [newDeferralPct, setNewDeferralPct] = useState('');
  const [newMatchPct, setNewMatchPct] = useState('');
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Quick Deposit / Credit / Debit / Overdraft modal
  const [adjustAcctId, setAdjustAcctId] = useState<string | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<'credit' | 'debit' | 'set'>('credit');
  const [adjustAmount, setAdjustAmount] = useState('500');
  const [adjustMemo, setAdjustMemo] = useState('Direct Deposit — Payroll Credit');
  const [adjustCategory, setAdjustCategory] = useState('Income');
  const [adjustRecordTx, setAdjustRecordTx] = useState(true);

  const [drafts, setDrafts] = useState<Record<string, AccountDraft>>({});

  React.useEffect(() => {
    setSelectedAccountIds([]);
    if (!selectedUser) {
      setDrafts({});
      return;
    }
    setDrafts(
      Object.fromEntries(
        (selectedUser.accounts || []).map((a) => [
          a.id,
          {
            name: a.name,
            nickname: a.nickname || '',
            employer: a.employer || '',
            deferralPct: a.deferralPct == null ? '' : String(a.deferralPct),
            matchPct: a.matchPct == null ? '' : String(a.matchPct),
            vestingPct: a.vestingPct == null ? '' : String(a.vestingPct),
            feePct: a.feePct == null ? '' : String(a.feePct),
            loanApr: a.loanApr == null ? '' : String(a.loanApr),
            beneficiaryName: a.beneficiaryName || '',
            beneficiaryRelationship: a.beneficiaryRelationship || '',
            mask: a.mask || '0000',
            routingNumber: a.routingNumber || '',
            accountNumber: a.accountNumber || '',
            balance: String(a.balance),
            creditLimit: a.creditLimit == null ? '' : String(a.creditLimit),
            statementBalance: a.statementBalance == null ? '' : String(a.statementBalance),
            apr: a.apr == null ? '' : String(a.apr),
            monthlyPayment: a.monthlyPayment == null ? '' : String(a.monthlyPayment),
            rewardsPoints: a.rewardsPoints == null ? '' : String(a.rewardsPoints),
            openedDate: a.openedDate || inputDate(0),
            locked: !!a.locked,
            autopay: !!a.autopay,
            isPrimary: !!a.isPrimary,
            favorite: !!a.favorite,
            hidden: !!a.hidden,
          },
        ])
      )
    );
  }, [selectedUser]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onCreateAccount({
      type: newType,
      name: newName.trim(),
      balance: Number(newBalance) || 0,
      creditLimit: newLimit === '' ? undefined : Number(newLimit),
      openedDate: newOpenedDate || inputDate(0),
      routingNumber: newRoutingNumber.trim() || undefined,
      accountNumber: newAccountNumber.trim() || undefined,
      employer: newType === '401k' ? newEmployer.trim() || undefined : undefined,
      deferralPct:
        newType === '401k' && newDeferralPct !== '' ? Number(newDeferralPct) : undefined,
      matchPct: newType === '401k' && newMatchPct !== '' ? Number(newMatchPct) : undefined,
    });
    if (ok) {
      setNewName('');
      setNewBalance('0');
      setNewLimit('');
      setNewOpenedDate(inputDate(0));
      setNewRoutingNumber('');
      setNewAccountNumber('');
      setNewEmployer('');
      setUseCustomEmployer(false);
      setNewDeferralPct('');
      setNewMatchPct('');
    }
  };

  const handleQuickAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !adjustAcctId) return;
    const acct = selectedUser.accounts.find((a) => a.id === adjustAcctId);
    if (!acct) return;

    if (adjustDirection === 'set' && onOverdraftAccount) {
      const targetBal = Number(adjustAmount);
      if (adjustAmount.trim() === '' || !Number.isFinite(targetBal)) return;
      const ok = await onOverdraftAccount({
        userId: selectedUser.id,
        accountId: acct.id,
        targetBalance: targetBal,
        recordTransaction: adjustRecordTx,
        description: adjustMemo.trim() || (targetBal < 0 ? 'Overdraft balance adjustment' : 'Balance adjustment'),
        category: adjustCategory,
        date: inputDate(0),
        status: 'posted',
      });
      if (ok) {
        setAdjustAcctId(null);
        setAdjustAmount('500');
      }
      return;
    }

    const rawAmt = Math.abs(Number(adjustAmount) || 0);
    if (rawAmt <= 0) return;

    // On deposit accounts: credit = +amount, debit = -amount
    // On credit cards & loans: credit/payment reduces balance (-amount), charge/debit increases balance (+amount)
    const isDebt = acct.type === 'credit-card' || acct.type === 'auto-loan' || acct.type === 'mortgage';
    const signedAmount = isDebt
      ? adjustDirection === 'credit'
        ? -rawAmt
        : rawAmt
      : adjustDirection === 'credit'
        ? rawAmt
        : -rawAmt;

    const ok = await onCreateLedgerEntry({
      userId: selectedUser.id,
      accountId: acct.id,
      description: adjustMemo.trim() || 'Balance adjustment',
      amount: signedAmount,
      category: adjustCategory,
      date: inputDate(0),
      status: 'posted',
    });
    if (ok) {
      setAdjustAcctId(null);
      setAdjustAmount('500');
    }
  };

  const [statementModal, setStatementModal] = useState<{
    accountId?: string;
    tab?: 'statement' | 'tax-1099' | 'tax-1098';
  } | null>(null);

  return (
    <div className="space-y-5">
      {/* Customer selector + Create Account */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-4 p-5">
          <CardHeader
            title="Active Customer Portfolio"
            subtitle="Choose whose accounts to inspect or reconcile"
            action={
              selectedUser ? (
                <div className="flex items-center gap-1">
                  <Btn
                    variant="secondary"
                    size="xs"
                    onClick={() => setStatementModal({ tab: 'tax-1099' })}
                  >
                    1099-INT
                  </Btn>
                  <Btn
                    variant="secondary"
                    size="xs"
                    onClick={() => setStatementModal({ tab: 'tax-1098' })}
                  >
                    1098
                  </Btn>
                </div>
              ) : undefined
            }
          />
          <div className="mt-3">
            <SelectInput
              aria-label="Choose customer"
              value={selectedUser?.id || ''}
              onChange={(e) => e.target.value && onSelectUser(e.target.value)}
              className="w-full"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} (@{u.username}) — {u.accountCount} accts
                </option>
              ))}
            </SelectInput>
          </div>
          {selectedUser && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 text-[12px]">
              <div className="rounded-xl bg-gray-50 dark:bg-white/[0.04] p-3">
                <span className="text-gray-500 dark:text-gray-400">Liquid Deposits</span>
                <p className="mt-0.5 text-[15px] font-bold text-gray-900 dark:text-white tabular-nums">
                  {fmtMoneyFull(
                    selectedUser.accounts
                      .filter((a) => ['checking', 'savings', 'cd'].includes(a.type))
                      .reduce((s, a) => s + Number(a.balance || 0), 0)
                  )}
                </p>
              </div>
              <div className="rounded-xl bg-gray-50 dark:bg-white/[0.04] p-3">
                <span className="text-gray-500 dark:text-gray-400">Card &amp; Loan Debt</span>
                <p className="mt-0.5 text-[15px] font-bold text-gray-900 dark:text-white tabular-nums">
                  {fmtMoneyFull(
                    selectedUser.accounts
                      .filter((a) => ['credit-card', 'auto-loan', 'mortgage'].includes(a.type))
                      .reduce((s, a) => s + Number(a.balance || 0), 0)
                  )}
                </p>
              </div>
              <div className="col-span-2 rounded-xl bg-gray-50 dark:bg-white/[0.04] p-3">
                <span className="text-gray-500 dark:text-gray-400">Retirement (401k)</span>
                <p className="mt-0.5 text-[15px] font-bold text-gray-900 dark:text-white tabular-nums">
                  {fmtMoneyFull(
                    selectedUser.accounts
                      .filter((a) => a.type === '401k')
                      .reduce((s, a) => s + Number(a.balance || 0), 0)
                  )}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  {selectedUser.accounts.filter((a) => a.type === '401k').length} plan
                  {selectedUser.accounts.filter((a) => a.type === '401k').length === 1 ? '' : 's'} · payroll deferrals &amp; employer match
                </p>
              </div>
            </div>
          )}
        </Card>

        <Card className="xl:col-span-8 p-5">
          <CardHeader
            title="Open New Account"
            subtitle="Provision checking, savings, CD, 401(k) retirement, credit card, auto loan, or mortgage with instant balance & mask"
          />
          <form onSubmit={handleCreate} className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Account Type
              </span>
              <SelectInput
                value={newType}
                onChange={(e) => {
                  const nextType = e.target.value as AccountType;
                  setNewType(nextType);
                  setUseCustomName(false);
                  setNewName(ACCOUNT_NAME_PRESETS[nextType][0] || '');
                }}
                className="w-full"
              >
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
                <option value="cd">Certificate of Deposit (CD)</option>
                <option value="401k">401(k) Retirement</option>
                <option value="credit-card">Credit Card</option>
                <option value="auto-loan">Auto Loan</option>
                <option value="mortgage">Mortgage</option>
              </SelectInput>
            </label>
            {newType === '401k' && (
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Employer (Plan Sponsor)
                </span>
                <SelectInput
                  value={useCustomEmployer ? '__custom__' : newEmployer}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setUseCustomEmployer(true);
                      setNewEmployer('');
                    } else {
                      setUseCustomEmployer(false);
                      setNewEmployer(e.target.value);
                    }
                  }}
                  className="w-full"
                >
                  <option value="">Select employer (optional)</option>
                  {EMPLOYER_PRESETS.map((employer) => (
                    <option key={employer} value={employer}>
                      {employer}
                    </option>
                  ))}
                  <option value="__custom__">Custom employer…</option>
                </SelectInput>
                {useCustomEmployer && (
                  <TextInput
                    className="mt-1.5"
                    placeholder="Enter employer name"
                    value={newEmployer}
                    onChange={(e) => setNewEmployer(e.target.value)}
                  />
                )}
              </label>
            )}
            {newType === '401k' && (
              <>
                <label className="block">
                  <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                    Employee Deferral (%)
                  </span>
                  <TextInput
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    placeholder="Optional"
                    value={newDeferralPct}
                    onChange={(e) => setNewDeferralPct(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                    Employer Match (%)
                  </span>
                  <TextInput
                    type="number"
                    min={0}
                    max={300}
                    step="1"
                    placeholder="Optional"
                    value={newMatchPct}
                    onChange={(e) => setNewMatchPct(e.target.value)}
                  />
                </label>
              </>
            )}
            <label className="block lg:col-span-2">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Account Display Name
              </span>
              <SelectInput
                value={useCustomName ? '__custom__' : newName}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setUseCustomName(true);
                    setNewName('');
                  } else {
                    setUseCustomName(false);
                    setNewName(e.target.value);
                  }
                }}
                className="w-full"
              >
                {(ACCOUNT_NAME_PRESETS[newType] || []).map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
                <option value="__custom__">Custom name…</option>
              </SelectInput>
              {useCustomName && (
                <TextInput
                  className="mt-1.5"
                  placeholder="Enter custom account display name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              )}
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Opened On
              </span>
              <TextInput
                type="date"
                value={newOpenedDate}
                onChange={(e) => setNewOpenedDate(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Routing Number (optional)
              </span>
              <TextInput
                value={newRoutingNumber}
                onChange={(e) => setNewRoutingNumber(e.target.value)}
                placeholder="021000021"
              />
            </label>
            <label className="block">
              <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Account Number (optional)
              </span>
              <TextInput
                value={newAccountNumber}
                onChange={(e) => setNewAccountNumber(e.target.value)}
                placeholder="0000001234"
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Opening Balance ($)
              </span>
              <TextInput
                type="number"
                step="0.01"
                value={newBalance}
                onChange={(e) => setNewBalance(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Credit Limit (opt.)
              </span>
              <TextInput
                type="number"
                step="0.01"
                min="0"
                placeholder="15000"
                value={newLimit}
                onChange={(e) => setNewLimit(e.target.value)}
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
              <Btn type="submit" variant="primary" disabled={busy || isReadOnly || !selectedUser}>
                <Plus className="w-4 h-4" />
                Add Account
              </Btn>
            </div>
          </form>
        </Card>
      </div>

      {/* Bulk Account Controls */}
      {selectedAccountIds.length > 0 && !isReadOnly && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/15 px-4 py-2.5 text-[12.5px]">
          <span className="font-semibold text-[#0060F0] dark:text-blue-300">
            {selectedAccountIds.length} account{selectedAccountIds.length === 1 ? '' : 's'} selected
          </span>
          <div className="flex flex-wrap gap-2">
            <Btn
              variant="secondary"
              size="xs"
              disabled={busy}
              onClick={async () => {
                const ok = await onBulkAccounts(selectedAccountIds, 'lock');
                if (ok) setSelectedAccountIds([]);
              }}
            >
              <Lock className="w-3.5 h-3.5" /> Lock Selected
            </Btn>
            <Btn
              variant="secondary"
              size="xs"
              disabled={busy}
              onClick={async () => {
                const ok = await onBulkAccounts(selectedAccountIds, 'unlock');
                if (ok) setSelectedAccountIds([]);
              }}
            >
              <Unlock className="w-3.5 h-3.5" /> Unlock Selected
            </Btn>
            <Btn variant="danger" size="xs" disabled={busy} onClick={() => setBulkDeleteOpen(true)}>
              <Trash2 className="w-3.5 h-3.5" /> Delete Selected
            </Btn>
          </div>
        </div>
      )}

      {/* Account Cards Grid */}
      {!selectedUser || selectedUser.accounts.length === 0 ? (
        <Card className="p-8">
          <EmptyState
            icon={<WalletCards className="w-5 h-5" />}
            title="No accounts on this profile"
            detail="Use the form above to provision a checking, savings, card, CD, or loan account."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {selectedUser.accounts.map((account) => {
            const draft: AccountDraft = drafts[account.id] || {
              name: account.name,
              nickname: account.nickname || '',
              employer: account.employer || '',
              deferralPct: account.deferralPct == null ? '' : String(account.deferralPct),
              matchPct: account.matchPct == null ? '' : String(account.matchPct),
              vestingPct: account.vestingPct == null ? '' : String(account.vestingPct),
              feePct: account.feePct == null ? '' : String(account.feePct),
              loanApr: account.loanApr == null ? '' : String(account.loanApr),
              beneficiaryName: account.beneficiaryName || '',
              beneficiaryRelationship: account.beneficiaryRelationship || '',
              mask: account.mask || '0000',
              balance: String(account.balance),
              creditLimit: account.creditLimit == null ? '' : String(account.creditLimit),
              statementBalance: account.statementBalance == null ? '' : String(account.statementBalance),
              apr: account.apr == null ? '' : String(account.apr),
              monthlyPayment: account.monthlyPayment == null ? '' : String(account.monthlyPayment),
              rewardsPoints: account.rewardsPoints == null ? '' : String(account.rewardsPoints),
              openedDate: account.openedDate || inputDate(0),
              locked: !!account.locked,
              autopay: !!aBool(account.autopay),
              isPrimary: !!account.isPrimary,
              favorite: !!account.favorite,
              hidden: !!account.hidden,
            };
            const hasCardArt = account.type === 'checking' || account.type === 'credit-card';
            const isCard = account.type === 'credit-card';
            const isLoan = account.type === 'auto-loan' || account.type === 'mortgage';

            function aBool(v?: boolean) {
              return !!v;
            }

            const exportStatement = () => {
              downloadCsv(
                `${selectedUser.username}-${account.type}-${account.mask}-statement.csv`,
                ['Date', 'Description', 'Category', 'Status', 'Amount'],
                (account.transactions || []).map((t) => [
                  t.date.slice(0, 10),
                  t.description,
                  t.category,
                  t.status,
                  t.amount,
                ])
              );
            };

            const replaceCard = async () => {
              const newMask = String(Math.floor(1000 + Math.random() * 9000));
              await onSaveAccount(account.id, {
                name: draft.name,
                nickname: draft.nickname,
                mask: newMask,
                balance: Number(draft.balance),
                creditLimit: draft.creditLimit === '' ? null : Number(draft.creditLimit),
                statementBalance: draft.statementBalance === '' ? null : Number(draft.statementBalance),
                apr: draft.apr === '' ? undefined : Number(draft.apr),
                monthlyPayment: draft.monthlyPayment === '' ? undefined : Number(draft.monthlyPayment),
                rewardsPoints: draft.rewardsPoints === '' ? undefined : Number(draft.rewardsPoints),
                openedDate: draft.openedDate || account.openedDate || inputDate(0),
                replacedAt: new Date().toISOString(),
                locked: false,
                autopay: draft.autopay,
                isPrimary: draft.isPrimary,
                favorite: draft.favorite,
                hidden: draft.hidden,
              });
            };

            return (
              <Card key={account.id} className="p-5 border-t-[3px] border-t-[#1A4488]">
                {/* Authentic Chase Account Header with Card Art / Icon */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {!isReadOnly && (
                      <Checkbox
                        checked={selectedAccountIds.includes(account.id)}
                        onChange={(e) =>
                          setSelectedAccountIds((prev) =>
                            e.target.checked
                              ? [...new Set([...prev, account.id])]
                              : prev.filter((id) => id !== account.id)
                          )
                        }
                        className="mt-1.5"
                      />
                    )}
                    {hasCardArt ? (
                      <div className="w-[68px] shrink-0 rounded-[4px] overflow-hidden shadow-sm border border-gray-200">
                        <ChaseCardImage product={cardProductFor(account.name, account.type)} />
                      </div>
                    ) : account.type === '401k' ? (
                      <RetirementPlanLogo size="lg" employer={account.employer} />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-[#F2F6FB] border border-[#CFE0F0] flex items-center justify-center shrink-0">
                        <ChaseIcon name={iconForAccountType(account.type)} size={24} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-[15px] font-semibold text-[#1A4488] dark:text-blue-300 truncate">
                          {account.nickname ? `${account.nickname} (${account.name})` : account.name}
                        </h4>
                      </div>
                      <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-0.5">
                        •••• {account.mask} · Opened {fmtDateShort(account.openedDate || account.createdAt)} · {(account.transactions || []).length} transactions
                        {account.type === '401k' && account.employer ? ` · ${account.employer}` : ''}
                        {account.rewardsPoints ? ` · ${account.rewardsPoints.toLocaleString()} pts` : ''}
                      </p>
                      <p
                        className={`text-[20px] font-light tracking-tight mt-1 tabular-nums ${
                          !isCard && !isLoan && account.balance < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-gray-900 dark:text-white'
                        }`}
                      >
                        {fmtMoneyFull(account.balance)}
                        <span className="ml-2 text-[11px] font-normal text-gray-500">
                          {isCard ? 'Current balance' : isLoan ? 'Principal balance' : 'Available balance'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1">
                      {!isCard && !isLoan && account.balance < 0 && (
                        <Badge tone="error">Overdrawn</Badge>
                      )}
                      {account.isPrimary && <Badge tone="info">Primary</Badge>}
                      {account.locked && <Badge tone="warning">Locked</Badge>}
                      {account.hidden && <Badge tone="neutral">Hidden</Badge>}
                      <Badge tone="primary">{account.type}</Badge>
                    </div>
                  </div>
                </div>

                {/* Quick Money Actions Row (Credit/Deposit, Debit/Charge, Overdraft, Statement CSV, Replace Card) */}
                <div className="mt-3.5 pt-3 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center gap-2">
                  {!isReadOnly && (
                    <>
                      <Btn
                        variant="secondary"
                        size="xs"
                        disabled={busy}
                        onClick={() => {
                          setAdjustAcctId(account.id);
                          setAdjustDirection('credit');
                          setAdjustAmount('500');
                          setAdjustMemo(
                            isCard
                              ? 'Payment Thank You — Mobile'
                              : isLoan
                              ? 'Principal Reduction Payment'
                              : 'Direct Deposit — Payroll Credit'
                          );
                          setAdjustCategory(isCard || isLoan ? 'Payment' : 'Income');
                        }}
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                        {isCard || isLoan ? 'Post Credit / Payment' : 'Deposit / Credit Funds'}
                      </Btn>
                      <Btn
                        variant="secondary"
                        size="xs"
                        disabled={busy}
                        onClick={() => {
                          setAdjustAcctId(account.id);
                          setAdjustDirection('debit');
                          setAdjustAmount('500');
                          setAdjustMemo(isCard ? 'Card Purchase Adjustment' : 'Account Debit Adjustment');
                          setAdjustCategory(isCard ? 'Shopping' : 'Bills');
                        }}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5 text-rose-600" />
                        {isCard ? 'Post Purchase / Charge' : 'Debit / Withdraw'}
                      </Btn>
                      {canOverdraft && onOverdraftAccount && (
                        <Btn
                          variant="secondary"
                          size="xs"
                          disabled={busy}
                          onClick={() => {
                            setAdjustAcctId(account.id);
                            setAdjustDirection('set');
                            setAdjustAmount(account.balance < 0 ? String(account.balance) : '-1000');
                            setAdjustMemo('Overdraft balance adjustment');
                            setAdjustCategory('Adjustment');
                            setAdjustRecordTx(true);
                          }}
                          title="Set or overdraft this account to any positive or negative amount"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5 text-rose-600" />
                          Overdraft / Set Balance
                        </Btn>
                      )}
                      {hasCardArt && (
                        <Btn
                          variant="ghost"
                          size="xs"
                          disabled={busy}
                          onClick={() => void replaceCard()}
                          title="Issue replacement card with new 4-digit mask"
                        >
                          <CreditCard className="w-3.5 h-3.5" /> Replace Card
                        </Btn>
                      )}
                    </>
                  )}
                  <Btn
                    variant="ghost"
                    size="xs"
                    onClick={() => setStatementModal({ accountId: account.id, tab: 'statement' })}
                  >
                    <Printer className="w-3.5 h-3.5" /> Printable Statement
                  </Btn>
                  <Btn variant="ghost" size="xs" onClick={exportStatement}>
                    <Download className="w-3.5 h-3.5" /> Statement CSV
                  </Btn>
                </div>

                {/* Editable Account Parameters */}
                <div className="mt-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <label className="block col-span-2 sm:col-span-1">
                    <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                      Product Name
                    </span>
                    <TextInput
                      value={draft.name}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, name: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                      Dashboard Nickname
                    </span>
                    <TextInput
                      placeholder="Optional nickname"
                      value={draft.nickname}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, nickname: e.target.value },
                        }))
                      }
                    />
                  </label>
                  {account.type === '401k' && (
                    <label className="block">
                      <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                        Employer (Plan Sponsor)
                      </span>
                      <SelectInput
                        className="w-full"
                        value={customEmployerIds[account.id] ? '__custom__' : draft.employer}
                        onChange={(e) => {
                          const value = e.target.value;
                          setCustomEmployerIds((prev) => ({
                            ...prev,
                            [account.id]: value === '__custom__',
                          }));
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, employer: value === '__custom__' ? '' : value },
                          }));
                        }}
                      >
                        <option value="">Not set</option>
                        {EMPLOYER_PRESETS.map((employer) => (
                          <option key={employer} value={employer}>
                            {employer}
                          </option>
                        ))}
                        {draft.employer &&
                          !customEmployerIds[account.id] &&
                          !EMPLOYER_PRESETS.includes(draft.employer) && (
                            <option value={draft.employer}>{draft.employer}</option>
                          )}
                        <option value="__custom__">Custom employer…</option>
                      </SelectInput>
                      {customEmployerIds[account.id] && (
                        <TextInput
                          className="mt-1.5"
                          placeholder="Enter employer name"
                          value={draft.employer}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [account.id]: { ...draft, employer: e.target.value },
                            }))
                          }
                        />
                      )}
                      <p className="mt-1 text-[10.5px] text-gray-500 dark:text-gray-400">
                        Plan terms used by history generation.
                      </p>
                    </label>
                  )}
                  {account.type === '401k' && (
                    <>
                      <label className="block">
                        <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                          Employee Deferral (%)
                        </span>
                        <TextInput
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          placeholder="Not set"
                          value={draft.deferralPct}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [account.id]: { ...draft, deferralPct: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                          Employer Match (% of deferral)
                        </span>
                        <TextInput
                          type="number"
                          min={0}
                          max={300}
                          step="1"
                          placeholder="Not set"
                          value={draft.matchPct}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [account.id]: { ...draft, matchPct: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                          Vested (%)
                        </span>
                        <TextInput
                          type="number"
                          min={0}
                          max={100}
                          step="1"
                          placeholder="Not set"
                          value={draft.vestingPct}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [account.id]: { ...draft, vestingPct: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                          Plan Fee (% / yr)
                        </span>
                        <TextInput
                          type="number"
                          min={0}
                          max={100}
                          step="0.05"
                          placeholder="Not set"
                          value={draft.feePct}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [account.id]: { ...draft, feePct: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                          Loan APR (%)
                        </span>
                        <TextInput
                          type="number"
                          min={0}
                          max={50}
                          step="0.1"
                          placeholder="Not set"
                          value={draft.loanApr}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [account.id]: { ...draft, loanApr: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                          Beneficiary
                        </span>
                        <TextInput
                          placeholder="Full name"
                          value={draft.beneficiaryName}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [account.id]: { ...draft, beneficiaryName: e.target.value },
                            }))
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                          Beneficiary Relationship
                        </span>
                        <TextInput
                          placeholder="e.g. Spouse"
                          value={draft.beneficiaryRelationship}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [account.id]: { ...draft, beneficiaryRelationship: e.target.value },
                            }))
                          }
                        />
                      </label>
                    </>
                  )}
                  <label className="block">
                    <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                      Last 4 Digits
                    </span>
                    <TextInput
                      maxLength={4}
                      value={draft.mask}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, mask: e.target.value.replace(/\D/g, '').slice(0, 4) },
                        }))
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                      Routing Number
                    </span>
                    <TextInput
                      value={draft.routingNumber}
                      placeholder="021000021"
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, routingNumber: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                      Account Number
                    </span>
                    <TextInput
                      value={draft.accountNumber}
                      placeholder="0000001234"
                      onChange={(e) => {
                        const val = e.target.value;
                        const digits = val.replace(/\D/g, '');
                        setDrafts((prev) => ({
                          ...prev,
                          [account.id]: {
                            ...draft,
                            accountNumber: val,
                            ...(digits.length >= 4 ? { mask: digits.slice(-4) } : {}),
                          },
                        }));
                      }}
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                      Opened On
                    </span>
                    <TextInput
                      type="date"
                      value={draft.openedDate || inputDate(0)}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, openedDate: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                      Balance ($)
                    </span>
                    <TextInput
                      type="number"
                      step="0.01"
                      value={draft.balance}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, balance: e.target.value },
                        }))
                      }
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                      {isCard
                        ? 'Credit Limit ($)'
                        : isLoan
                          ? 'Monthly Payment ($)'
                          : account.type === '401k'
                            ? 'Rate of Return (%)'
                            : 'APR / APY (%)'}
                    </span>
                    {isCard ? (
                      <TextInput
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="15000"
                        value={draft.creditLimit}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, creditLimit: e.target.value },
                          }))
                        }
                      />
                    ) : isLoan ? (
                      <TextInput
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="1850"
                        value={draft.monthlyPayment}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, monthlyPayment: e.target.value },
                          }))
                        }
                      />
                    ) : (
                      <TextInput
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="4.10"
                        value={draft.apr}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, apr: e.target.value },
                          }))
                        }
                      />
                    )}
                  </label>
                  <label className="block">
                    <span className="block text-[10.5px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                      {isCard
                        ? 'Ultimate Rewards® Pts'
                        : account.type === '401k'
                          ? 'Rate of Return (%)'
                          : 'APR (%)'}
                    </span>
                    {isCard ? (
                      <TextInput
                        type="number"
                        min="0"
                        step="1"
                        placeholder="65000"
                        value={draft.rewardsPoints}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, rewardsPoints: e.target.value },
                          }))
                        }
                      />
                    ) : (
                      <TextInput
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="5.25"
                        value={draft.apr}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, apr: e.target.value },
                          }))
                        }
                      />
                    )}
                  </label>
                </div>

                {/* Account Flags & Save Footer */}
                <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3.5 text-[12px] text-gray-600 dark:text-gray-300">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <Checkbox
                        checked={draft.locked}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, locked: e.target.checked },
                          }))
                        }
                      />
                      Locked
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <Checkbox
                        checked={draft.autopay}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, autopay: e.target.checked },
                          }))
                        }
                      />
                      Autopay
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <Checkbox
                        checked={draft.isPrimary}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, isPrimary: e.target.checked },
                          }))
                        }
                      />
                      Primary
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <Checkbox
                        checked={draft.favorite}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, favorite: e.target.checked },
                          }))
                        }
                      />
                      Favorite
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <Checkbox
                        checked={draft.hidden}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [account.id]: { ...draft, hidden: e.target.checked },
                          }))
                        }
                      />
                      Hidden
                    </label>
                  </div>
                  {!isReadOnly && (
                    <div className="flex items-center gap-2">
                      <Btn
                        variant="primary"
                        size="xs"
                        disabled={busy}
                        onClick={() =>
                          void onSaveAccount(account.id, {
                            name: draft.name,
                            nickname: draft.nickname,
                            ...(account.type === '401k'
                              ? {
                                  employer: draft.employer,
                                  deferralPct: draft.deferralPct === '' ? null : Number(draft.deferralPct),
                                  matchPct: draft.matchPct === '' ? null : Number(draft.matchPct),
                                  vestingPct: draft.vestingPct === '' ? null : Number(draft.vestingPct),
                                  feePct: draft.feePct === '' ? null : Number(draft.feePct),
                                  loanApr: draft.loanApr === '' ? null : Number(draft.loanApr),
                                  beneficiaryName: draft.beneficiaryName,
                                  beneficiaryRelationship: draft.beneficiaryRelationship,
                                }
                              : {}),
                            mask: draft.mask.length === 4 ? draft.mask : account.mask,
                            ...(draft.routingNumber.trim()
                              ? { routingNumber: draft.routingNumber.trim() }
                              : {}),
                            ...(draft.accountNumber.trim()
                              ? { accountNumber: draft.accountNumber.trim() }
                              : {}),
                            balance: Number(draft.balance),
                            creditLimit:
                              draft.creditLimit === '' ? null : Number(draft.creditLimit),
                            statementBalance:
                              isCard ? Number(draft.balance) : undefined,
                            apr: draft.apr === '' ? undefined : Number(draft.apr),
                            monthlyPayment:
                              draft.monthlyPayment === '' ? undefined : Number(draft.monthlyPayment),
                            rewardsPoints:
                              draft.rewardsPoints === '' ? undefined : Number(draft.rewardsPoints),
                            openedDate: draft.openedDate || account.openedDate || inputDate(0),
                            locked: draft.locked,
                            autopay: draft.autopay,
                            isPrimary: draft.isPrimary,
                            favorite: draft.favorite,
                            hidden: draft.hidden,
                          })
                        }
                      >
                        <Check className="w-3.5 h-3.5" /> Save Account
                      </Btn>
                      <Btn
                        variant="danger"
                        size="xs"
                        disabled={busy}
                        onClick={() => setDeleteTargetId(account.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Btn>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Quick Deposit / Credit / Debit / Overdraft Modal */}
      <Modal
        open={!!adjustAcctId}
        onClose={() => setAdjustAcctId(null)}
        title={
          adjustDirection === 'credit'
            ? 'Post Deposit / Credit & Reconcile Balance'
            : adjustDirection === 'set'
            ? 'Overdraft or Set Exact Account Balance'
            : 'Post Debit / Charge & Reconcile Balance'
        }
        footer={
          <>
            <Btn variant="secondary" onClick={() => setAdjustAcctId(null)}>
              Cancel
            </Btn>
            <Btn type="submit" form="quick-adjust-form" variant="primary" disabled={busy}>
              {busy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              {adjustDirection === 'set'
                ? 'Apply Target Balance'
                : 'Post to Ledger & Update Balance'}
            </Btn>
          </>
        }
      >
        <form id="quick-adjust-form" onSubmit={handleQuickAdjustSubmit} className="space-y-3">
          {(() => {
            const modalAcct = selectedUser?.accounts.find((a) => a.id === adjustAcctId);
            const curBal = Number(modalAcct?.balance || 0);
            const parsedAmt = Number(adjustAmount);
            const isDebt =
              modalAcct?.type === 'credit-card' ||
              modalAcct?.type === 'auto-loan' ||
              modalAcct?.type === 'mortgage';
            const previewBal = !Number.isFinite(parsedAmt)
              ? curBal
              : adjustDirection === 'set'
                ? parsedAmt
                : isDebt
                  ? adjustDirection === 'credit'
                    ? curBal - Math.abs(parsedAmt)
                    : curBal + Math.abs(parsedAmt)
                  : adjustDirection === 'credit'
                    ? curBal + Math.abs(parsedAmt)
                    : curBal - Math.abs(parsedAmt);
            const willOverdraft =
              modalAcct &&
              ['checking', 'savings', 'cd'].includes(modalAcct.type) &&
              previewBal < 0;

            return (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block text-[11.5px] font-semibold text-gray-700 mb-1">Direction</span>
                    <SelectInput
                      value={adjustDirection}
                      onChange={(e) => {
                        const next = e.target.value as 'credit' | 'debit' | 'set';
                        setAdjustDirection(next);
                        if (next === 'set') {
                          setAdjustMemo('Overdraft balance adjustment');
                          setAdjustCategory('Adjustment');
                          const v = Number(adjustAmount);
                          if (Number.isFinite(v) && v > 0) setAdjustAmount(String(-v));
                        } else if (Number(adjustAmount) < 0) {
                          setAdjustAmount(String(Math.abs(Number(adjustAmount))));
                        }
                      }}
                      className="w-full"
                    >
                      <option value="credit">Credit / Deposit / Payment</option>
                      <option value="debit">
                        {canOverdraft ? 'Debit / Overdraft / Charge' : 'Debit / Withdrawal / Charge'}
                      </option>
                      {canOverdraft && onOverdraftAccount && (
                        <option value="set">Overdraft / Set Exact Balance (=)</option>
                      )}
                    </SelectInput>
                  </label>
                  <label className="block">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11.5px] font-semibold text-gray-700">
                        {adjustDirection === 'set' ? 'Target Balance ($)' : 'Amount ($)'}
                      </span>
                      {adjustDirection === 'set' && (
                        <button
                          type="button"
                          onClick={() => {
                            const v = Number(adjustAmount);
                            if (Number.isFinite(v) && v !== 0) setAdjustAmount(String(-Math.abs(v)));
                            else setAdjustAmount('-1000');
                          }}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Set negative (−)
                        </button>
                      )}
                    </div>
                    <TextInput
                      type="number"
                      min={adjustDirection === 'set' ? undefined : '0.01'}
                      step="0.01"
                      value={adjustAmount}
                      onChange={(e) => setAdjustAmount(e.target.value)}
                      required
                    />
                  </label>
                </div>
                {adjustDirection === 'set' && (
                  <label className="inline-flex items-center gap-2 text-[12px] text-gray-700 cursor-pointer">
                    <Checkbox
                      checked={adjustRecordTx}
                      onChange={(e) => setAdjustRecordTx(e.target.checked)}
                    />
                    Record reconciling ledger entry on statement
                  </label>
                )}
                {(adjustDirection !== 'set' || adjustRecordTx) && (
                  <>
                    <label className="block">
                      <span className="block text-[11.5px] font-semibold text-gray-700 mb-1">
                        Statement Description / Memo
                      </span>
                      <TextInput
                        value={adjustMemo}
                        onChange={(e) => setAdjustMemo(e.target.value)}
                        required
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[11.5px] font-semibold text-gray-700 mb-1">Category</span>
                      <SelectInput
                        value={adjustCategory}
                        onChange={(e) => setAdjustCategory(e.target.value)}
                        className="w-full"
                      >
                        {['Adjustment', 'Income', 'Payment', 'Deposit', 'Transfer', 'Zelle', 'Wire', 'Shopping', 'Dining', 'Travel', 'Bills', 'Other'].map(
                          (c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          )
                        )}
                      </SelectInput>
                    </label>
                  </>
                )}
                {modalAcct && adjustAmount.trim() !== '' && Number.isFinite(parsedAmt) && (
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
              </>
            );
          })()}
        </form>
      </Modal>

      {/* Bulk Delete Accounts Modal */}
      <Modal
        open={bulkDeleteOpen}
        onClose={() => {
          setBulkDeleteOpen(false);
          setBulkDeleteConfirm('');
        }}
        title={`Delete ${selectedAccountIds.length} Accounts`}
        footer={
          <>
            <Btn variant="secondary" onClick={() => setBulkDeleteOpen(false)}>
              Cancel
            </Btn>
            <Btn
              variant="danger"
              disabled={busy || bulkDeleteConfirm !== 'DELETE SELECTED ACCOUNTS'}
              onClick={async () => {
                const ok = await onBulkAccounts(
                  selectedAccountIds,
                  'delete',
                  bulkDeleteConfirm
                );
                if (ok) {
                  setSelectedAccountIds([]);
                  setBulkDeleteConfirm('');
                  setBulkDeleteOpen(false);
                }
              }}
            >
              Delete Accounts
            </Btn>
          </>
        }
      >
        <p className="text-[13px] text-gray-600 dark:text-gray-300">
          Type <code className="font-mono font-bold text-[#F04438]">DELETE SELECTED ACCOUNTS</code> to permanently delete the selected accounts and their attached ledger history:
        </p>
        <TextInput
          className="mt-3"
          value={bulkDeleteConfirm}
          onChange={(e) => setBulkDeleteConfirm(e.target.value)}
          placeholder="DELETE SELECTED ACCOUNTS"
        />
      </Modal>

      {/* Single Account Delete Modal */}
      <Modal
        open={!!deleteTargetId}
        onClose={() => setDeleteTargetId(null)}
        title="Delete Account"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setDeleteTargetId(null)}>
              Cancel
            </Btn>
            <Btn
              variant="danger"
              disabled={busy}
              onClick={async () => {
                if (deleteTargetId) await onDeleteAccount(deleteTargetId);
                setDeleteTargetId(null);
              }}
            >
              Delete Account
            </Btn>
          </>
        }
      >
        <p className="text-[13px] text-gray-600 dark:text-gray-300">
          Delete this account and all of its attached ledger entries?
        </p>
      </Modal>
      {statementModal && selectedUser && (
        <StatementModal
          user={selectedUser}
          initialAccountId={statementModal.accountId}
          initialTab={statementModal.tab}
          onClose={() => setStatementModal(null)}
        />
      )}
    </div>
  );
};

/* =============================== 2. LEDGER TAB ============================= */

interface LedgerProps {
  users: AdminUserRow[];
  selectedUser: User | null;
  globalTransactions: GlobalTransaction[];
  isReadOnly: boolean;
  busy: boolean;
  onSelectUser: (id: string | null) => void;
  onCreateLedgerEntry: (payload: {
    userId: string;
    accountId: string;
    description: string;
    amount: number;
    category: string;
    date: string;
    status: 'posted' | 'pending';
  }) => Promise<boolean>;
  onUpdateLedgerEntry: (
    userId: string,
    txId: string,
    patch: {
      description: string;
      amount: number;
      category: string;
      status: 'posted' | 'pending';
    }
  ) => Promise<boolean>;
  onDeleteLedgerEntry: (userId: string, txId: string) => Promise<void>;
}

export const LedgerTab: React.FC<LedgerProps> = ({
  users,
  selectedUser,
  globalTransactions,
  isReadOnly,
  busy,
  onSelectUser,
  onCreateLedgerEntry,
  onUpdateLedgerEntry,
  onDeleteLedgerEntry,
}) => {
  const [scopeUserId, setScopeUserId] = useState<string>('__all__');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'posted' | 'pending'>('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [throughDate, setThroughDate] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  // Add Ledger Entry Form
  const [targetAccountId, setTargetAccountId] = useState('');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Shopping');
  const [txDate, setTxDate] = useState(() => inputDate(0));
  const [txStatus, setTxStatus] = useState<'posted' | 'pending'>('posted');

  // Edit Modal state
  const [editingTx, setEditingTx] = useState<GlobalTransaction | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editCat, setEditCat] = useState('');
  const [editStatus, setEditStatus] = useState<'posted' | 'pending'>('posted');
  const [deletingTx, setDeletingTx] = useState<GlobalTransaction | null>(null);

  React.useEffect(() => {
    if (selectedUser && selectedUser.accounts.length > 0) {
      setTargetAccountId((prev) =>
        selectedUser.accounts.some((a) => a.id === prev) ? prev : selectedUser.accounts[0].id
      );
    }
  }, [selectedUser]);

  const filtered = useMemo(
    () =>
      globalTransactions.filter((t) => {
        if (scopeUserId !== '__all__' && t.userId !== scopeUserId) return false;
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (typeFilter !== 'all' && t.accountType !== typeFilter) return false;
        if (fromDate && t.date.slice(0, 10) < fromDate) return false;
        if (throughDate && t.date.slice(0, 10) > throughDate) return false;
        if (q.trim()) {
          const hay = `${t.username} ${t.fullName} ${t.accountName} ${t.description} ${t.category}`.toLowerCase();
          if (!hay.includes(q.trim().toLowerCase())) return false;
        }
        return true;
      }),
    [globalTransactions, scopeUserId, statusFilter, typeFilter, fromDate, throughDate, q]
  );

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !targetAccountId) return;
    const ok = await onCreateLedgerEntry({
      userId: selectedUser.id,
      accountId: targetAccountId,
      description: desc.trim(),
      amount: Number(amount),
      category,
      date: new Date(`${txDate}T12:00:00`).toISOString(),
      status: txStatus,
    });
    if (ok) {
      setDesc('');
      setAmount('');
    }
  };

  const openEdit = (tx: GlobalTransaction) => {
    setEditingTx(tx);
    setEditDesc(tx.description);
    setEditAmount(String(tx.amount));
    setEditCat(tx.category);
    setEditStatus(tx.status);
  };

  return (
    <div className="space-y-5">
      {/* Add Ledger Entry Studio */}
      {!isReadOnly && selectedUser && (
        <Card className="p-5">
          <CardHeader
            title={`Post Test Ledger Entry — ${selectedUser.fullName}`}
            subtitle="Applies the signed amount directly to the selected account balance (negative = debit, positive = credit / card purchase)"
            action={
              <SelectInput
                aria-label="Posting customer"
                value={selectedUser.id}
                onChange={(e) => onSelectUser(e.target.value)}
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    Post to: {u.fullName} (@{u.username})
                  </option>
                ))}
              </SelectInput>
            }
          />
          <form onSubmit={handleAddEntry} className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <label className="block lg:col-span-2">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Account
              </span>
              <SelectInput
                value={targetAccountId}
                onChange={(e) => setTargetAccountId(e.target.value)}
                className="w-full"
              >
                {selectedUser.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} (•••• {a.mask}) · {fmtMoneyFull(a.balance)}
                  </option>
                ))}
              </SelectInput>
            </label>
            <label className="block lg:col-span-2">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Description
              </span>
              <TextInput
                placeholder="e.g. Wire credit · Acme Advisory"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Signed Amount ($)
              </span>
              <TextInput
                type="number"
                step="0.01"
                placeholder="-42.50 or 1200"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Category
              </span>
              <SelectInput
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full"
              >
                <option value="Income">Income</option>
                <option value="Shopping">Shopping</option>
                <option value="Dining">Dining</option>
                <option value="Groceries">Groceries</option>
                <option value="Travel">Travel</option>
                <option value="Bills">Bills</option>
                <option value="Transfer">Transfer</option>
                <option value="Subscriptions">Subscriptions</option>
                <option value="Other">Other</option>
              </SelectInput>
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Date
              </span>
              <TextInput type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Status
              </span>
              <SelectInput
                value={txStatus}
                onChange={(e) => setTxStatus(e.target.value as 'posted' | 'pending')}
                className="w-full"
              >
                <option value="posted">Posted</option>
                <option value="pending">Pending</option>
              </SelectInput>
            </label>
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <Btn
                type="submit"
                variant="primary"
                disabled={busy || selectedUser.accounts.length === 0}
              >
                <Plus className="w-4 h-4" />
                Post &amp; Reconcile Balance
              </Btn>
            </div>
          </form>
        </Card>
      )}

      {/* Global / Filtered Ledger Explorer */}
      <Card className="overflow-hidden">
        <div className="p-4 border-b border-gray-200 dark:border-gray-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15.5px] font-semibold text-gray-900 dark:text-white">
                Global Ledger ({filtered.length.toLocaleString()})
              </h3>
              <p className="text-[12px] text-gray-500 dark:text-gray-400">
                Editing or deleting any entry automatically adjusts the underlying account balance by the delta
              </p>
            </div>
            <ExportBtn
              label="Export Ledger CSV"
              onClick={() =>
                downloadCsv(
                  'chase-simulator-ledger.csv',
                  ['Date', 'Username', 'Customer', 'Account', 'Type', 'Description', 'Category', 'Status', 'Amount', 'Generated'],
                  filtered.map((t) => [
                    t.date,
                    t.username,
                    t.fullName,
                    t.accountName,
                    t.accountType,
                    t.description,
                    t.category,
                    t.status,
                    t.amount,
                    t.simulated ? 'Yes' : 'No',
                  ])
                )
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <TextInput
                placeholder="Search merchant, customer, category…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
                className="pl-9"
              />
            </div>
            <SelectInput
              aria-label="Scope customer"
              value={scopeUserId}
              onChange={(e) => {
                setScopeUserId(e.target.value);
                if (e.target.value !== '__all__') onSelectUser(e.target.value);
                setPage(1);
              }}
            >
              <option value="__all__">All Customers</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} (@{u.username})
                </option>
              ))}
            </SelectInput>
            <SelectInput
              aria-label="Filter status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as typeof statusFilter);
                setPage(1);
              }}
            >
              <option value="all">All Statuses</option>
              <option value="posted">Posted</option>
              <option value="pending">Pending</option>
            </SelectInput>
            <SelectInput
              aria-label="Filter account type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Account Types</option>
              <option value="checking">Checking</option>
              <option value="savings">Savings</option>
              <option value="cd">CD</option>
              <option value="401k">401(k)</option>
              <option value="credit-card">Credit Card</option>
              <option value="auto-loan">Auto Loan</option>
              <option value="mortgage">Mortgage</option>
            </SelectInput>
            <div className="flex gap-1.5">
              <TextInput
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="px-2"
              />
              <TextInput
                type="date"
                aria-label="Through date"
                value={throughDate}
                onChange={(e) => {
                  setThroughDate(e.target.value);
                  setPage(1);
                }}
                className="px-2"
              />
            </div>
          </div>
        </div>

        {paged.length === 0 ? (
          <EmptyState title="No ledger transactions match these filters" />
        ) : (
          <TableShell>
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-white/[0.02]">
                <Th>Date</Th>
                <Th>Customer</Th>
                <Th>Account</Th>
                <Th>Description</Th>
                <Th>Category</Th>
                <Th>Status</Th>
                <Th className="text-right">Amount</Th>
                {!isReadOnly && <Th className="text-right">Actions</Th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800/70">
              {paged.map((t) => (
                <tr
                  key={`${t.userId}-${t.id}`}
                  className="hover:bg-gray-50/70 dark:hover:bg-white/[0.03]"
                >
                  <Td className="whitespace-nowrap text-[12px] text-gray-500">
                    {fmtDateShort(t.date)}
                  </Td>
                  <Td>
                    <p className="font-medium text-gray-900 dark:text-white text-[12.5px]">
                      {t.fullName}
                    </p>
                    <p className="text-[11px] text-gray-400">@{t.username}</p>
                  </Td>
                  <Td>
                    <p className="text-[12.5px] text-gray-800 dark:text-gray-200">{t.accountName}</p>
                    <p className="text-[11px] text-gray-400">{t.accountType}</p>
                  </Td>
                  <Td className="max-w-[260px] truncate font-medium text-gray-800 dark:text-gray-100">
                    {t.description} {t.simulated && <Badge tone="violet">Generated</Badge>}
                  </Td>
                  <Td>
                    <Badge tone="neutral">{t.category}</Badge>
                  </Td>
                  <Td>
                    <Badge tone={t.status === 'posted' ? 'success' : 'warning'}>
                      {t.status}
                    </Badge>
                  </Td>
                  <Td
                    className={`text-right font-semibold tabular-nums ${
                      t.amount >= 0 ? 'text-[#12B76A]' : 'text-gray-900 dark:text-white'
                    }`}
                  >
                    {fmtSignedMoney(t.amount)}
                  </Td>
                  {!isReadOnly && (
                    <Td className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Btn variant="ghost" size="xs" onClick={() => openEdit(t)}>
                          <Pencil className="w-3.5 h-3.5" />
                        </Btn>
                        <Btn variant="ghost" size="xs" onClick={() => setDeletingTx(t)}>
                          <Trash2 className="w-3.5 h-3.5 text-[#F04438]" />
                        </Btn>
                      </div>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </TableShell>
        )}

        <Pagination
          page={page}
          pages={pages}
          total={filtered.length}
          pageSize={pageSize}
          onPage={setPage}
          noun="ledger entries"
        />
      </Card>

      {/* Edit Ledger Entry Modal */}
      <Modal
        open={!!editingTx}
        onClose={() => setEditingTx(null)}
        title="Edit Test Ledger Entry"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setEditingTx(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy}
              onClick={async () => {
                if (!editingTx) return;
                const ok = await onUpdateLedgerEntry(editingTx.userId, editingTx.id, {
                  description: editDesc,
                  amount: Number(editAmount),
                  category: editCat,
                  status: editStatus,
                });
                if (ok) setEditingTx(null);
              }}
            >
              Save &amp; Reconcile
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[12px] text-gray-500 dark:text-gray-400">
            Account balance will automatically adjust by the difference from the prior amount.
          </p>
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">Description</span>
            <TextInput value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
          </label>
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">Signed Amount ($)</span>
            <TextInput
              type="number"
              step="0.01"
              value={editAmount}
              onChange={(e) => setEditAmount(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">Category</span>
            <TextInput value={editCat} onChange={(e) => setEditCat(e.target.value)} />
          </label>
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">Status</span>
            <SelectInput
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as 'posted' | 'pending')}
              className="w-full"
            >
              <option value="posted">Posted</option>
              <option value="pending">Pending</option>
            </SelectInput>
          </label>
        </div>
      </Modal>

      {/* Delete Ledger Entry Modal */}
      <Modal
        open={!!deletingTx}
        onClose={() => setDeletingTx(null)}
        title="Delete Ledger Entry & Reverse Balance"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setDeletingTx(null)}>
              Cancel
            </Btn>
            <Btn
              variant="danger"
              disabled={busy}
              onClick={async () => {
                if (deletingTx) await onDeleteLedgerEntry(deletingTx.userId, deletingTx.id);
                setDeletingTx(null);
              }}
            >
              Delete &amp; Reverse
            </Btn>
          </>
        }
      >
        <p className="text-[13px] text-gray-600 dark:text-gray-300">
          Delete <strong>{deletingTx?.description}</strong> ({fmtMoneyFull(deletingTx?.amount ?? 0)}) from{' '}
          <strong>{deletingTx?.accountName}</strong>? Its amount will be reversed from the account balance.
        </p>
      </Modal>
    </div>
  );
};
