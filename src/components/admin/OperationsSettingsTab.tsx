/* -------------------------------------------------------------------------- */
/* Admin Console — Payments & Disputes, Audit Trail, Settings & Backup        */
/* -------------------------------------------------------------------------- */
import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarClock,
  Camera,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  Globe,
  HardDrive,
  KeyRound,
  Link2,
  LockKeyhole,
  Phone,
  LogOut,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { ZelleLogo } from '../ChaseAssets';
import {
  Badge,
  Btn,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  Modal,
  SelectInput,
  TableShell,
  Td,
  TextInput,
  Th,
  fmtBytes,
  fmtDateShort,
  fmtDateTime,
  fmtMoneyFull,
  fmtUptime,
} from './ui';
import {
  AdminAccountRow,
  AdminCapabilities,
  AdminSuperPrivileges,
  AdminUserRow,
  DEFAULT_ADMIN_CAPABILITIES,
  DEFAULT_ADMIN_SUPER_PRIVILEGES,
  GlobalDispute,
  LinkedCheckingAccount,
  OverviewAnalytics,
  SUPER_PRIVILEGE_LABELS,
  SimulatorSettings,
  SuperAccess,
  User,
  countSuperPrivileges,
  hasSuperPrivilege,
  inputDate,
} from './types';

/* ======================== 1. PAYMENTS & DISPUTES TAB ======================= */

interface OperationsProps {
  users: AdminUserRow[];
  selectedUser: User | null;
  globalDisputes: GlobalDispute[];
  isReadOnly: boolean;
  /** Super Administrator "Batch Engines" privilege. */
  canRunBatchEngines?: boolean;
  /** Super Administrator "Overdraft & Unlimited Amounts" privilege. */
  canOverdraft?: boolean;
  busy: boolean;
  linkedCheckingAccounts?: LinkedCheckingAccount[];
  onSendFromChecking?: (payload: {
    userId: string;
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    memo: string;
  }) => Promise<boolean>;
  onSelectUser: (id: string) => void;
  onTransfer: (payload: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    description: string;
    transferType?: string;
  }) => Promise<boolean>;
  onCreatePayee: (payload: {
    name: string;
    accountNumber: string;
    category: string;
  }) => Promise<boolean>;
  onUpdatePayee: (
    payeeId: string,
    patch: { name: string; accountNumber: string; category: string }
  ) => Promise<boolean>;
  onDeletePayee: (payeeId: string) => Promise<void>;
  onCreateSchedule: (payload: {
    kind: 'transfer' | 'bill' | 'card' | 'loan';
    label: string;
    fromAccountId: string;
    toAccountId?: string;
    payeeId?: string;
    amount: number;
    date: string;
    frequency: 'once' | 'monthly';
  }) => Promise<boolean>;
  onUpdateSchedule: (
    paymentId: string,
    patch: {
      label?: string;
      amount?: number;
      date?: string;
      frequency?: 'once' | 'monthly';
      status?: 'scheduled' | 'paused' | 'cancelled';
    }
  ) => Promise<boolean>;
  onDeleteSchedule: (paymentId: string) => Promise<void>;
  onOpenDispute: (payload: {
    accountId: string;
    transactionId: string;
    reason: string;
  }) => Promise<boolean>;
  onSetDisputeStatus: (
    userId: string,
    disputeId: string,
    status: 'open' | 'resolved' | 'denied'
  ) => Promise<void>;
  onIssueRefund: (userId: string, disputeId: string) => Promise<void>;
  onCreateLedgerEntry: (payload: {
    userId: string;
    accountId: string;
    description: string;
    amount: number;
    category: string;
    date: string;
    status: 'posted' | 'pending';
  }) => Promise<boolean>;
  onProcessScheduled?: (opts: {
    userId?: string;
    paymentId?: string;
    forceAll?: boolean;
    allowOverdraft?: boolean;
  }) => Promise<void>;
  onRunMonthEndClose?: (opts: { userId?: string }) => Promise<void>;
}

export const OperationsTab: React.FC<OperationsProps> = ({
  users,
  selectedUser,
  globalDisputes,
  isReadOnly,
  canRunBatchEngines = false,
  canOverdraft = false,
  busy,
  linkedCheckingAccounts = [],
  onSendFromChecking,
  onSelectUser,
  onTransfer,
  onCreatePayee,
  onUpdatePayee,
  onDeletePayee,
  onCreateSchedule,
  onUpdateSchedule,
  onDeleteSchedule,
  onOpenDispute,
  onSetDisputeStatus,
  onIssueRefund,
  onCreateLedgerEntry,
  onProcessScheduled,
  onRunMonthEndClose,
}) => {
  // Zelle / Wire / QuickDeposit rail state
  const [railMode, setRailMode] = useState<'zelle' | 'wire' | 'deposit'>('zelle');
  const [railDirection, setRailDirection] = useState<'in' | 'out'>('in');
  const [railAccountId, setRailAccountId] = useState('');
  const [railCounterparty, setRailCounterparty] = useState('Jordan Taylor');
  const [railAmount, setRailAmount] = useState('350');
  const [railMemo, setRailMemo] = useState('Rent split');

  // Linked Checking → Assigned User transfer state
  const [sendFromAcctId, setSendFromAcctId] = useState('');
  const [sendToAcctId, setSendToAcctId] = useState('');
  const [sendAmt, setSendAmt] = useState('');
  const [sendMemo, setSendMemo] = useState('');

  // Transfer state
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [transferAmt, setTransferAmt] = useState('');
  const [transferType, setTransferType] = useState('direct-deposit');
  const [transferDesc, setTransferDesc] = useState('Direct deposit');
  const [schedAllowOverdraft, setSchedAllowOverdraft] = useState(true);

  const transferTypeOptions = [
    { value: 'direct-deposit', label: 'Direct deposit' },
    { value: 'payroll', label: 'Payroll deposit' },
    { value: 'ach', label: 'ACH transfer' },
    { value: 'wire', label: 'Wire transfer' },
    { value: 'internal', label: 'Internal transfer' },
    { value: 'bill-pay', label: 'Bill pay' },
    { value: 'loan-payment', label: 'Loan payment' },
    { value: 'card-payment', label: 'Card payment' },
    { value: 'vendor-payment', label: 'Vendor payment' },
    { value: 'customer-refund', label: 'Customer refund' },
  ];

  // Payee state
  const [payeeName, setPayeeName] = useState('');
  const [payeeAcct, setPayeeAcct] = useState('');
  const [payeeCat, setPayeeCat] = useState('Utilities');
  const [editingPayee, setEditingPayee] = useState<User['payees'][number] | null>(null);

  // Schedule state
  const [schedKind, setSchedKind] = useState<'transfer' | 'bill' | 'card' | 'loan'>('bill');
  const [schedLabel, setSchedLabel] = useState('');
  const [schedFromId, setSchedFromId] = useState('');
  const [schedTargetId, setSchedTargetId] = useState('');
  const [schedPayeeId, setSchedPayeeId] = useState('');
  const [schedAmt, setSchedAmt] = useState('');
  const [schedDate, setSchedDate] = useState(() => inputDate(-3));
  const [schedFreq, setSchedFreq] = useState<'once' | 'monthly'>('monthly');
  const [editingSched, setEditingSched] = useState<NonNullable<User['scheduledPayments']>[number] | null>(null);

  // Dispute state
  const [disputePurchase, setDisputePurchase] = useState('');
  const [disputeReason, setDisputeReason] = useState('Unauthorized merchant charge');
  const [disputeScope, setDisputeScope] = useState<'customer' | 'global'>('global');

  React.useEffect(() => {
    if (linkedCheckingAccounts.length > 0) {
      setSendFromAcctId((prev) =>
        linkedCheckingAccounts.some((a) => a.id === prev) ? prev : linkedCheckingAccounts[0].id
      );
    }
  }, [linkedCheckingAccounts]);

  React.useEffect(() => {
    if (!selectedUser) return;
    const deposits = selectedUser.accounts.filter((a) =>
      ['checking', 'savings', 'cd'].includes(a.type)
    );
    const defaultFrom = deposits[0]?.id || selectedUser.accounts[0]?.id || '';
    setFromId(defaultFrom);
    setSendToAcctId((prev) => (deposits.some((a) => a.id === prev) ? prev : deposits[0]?.id || ''));
    const second = selectedUser.accounts.find((a) => a.id !== defaultFrom)?.id || '';
    setToId(second);
    setSchedFromId(defaultFrom);
    setSchedTargetId(second);
    setSchedPayeeId(selectedUser.payees?.[0]?.id || '');
  }, [selectedUser]);

  const depositAccounts = useMemo(
    () =>
      (selectedUser?.accounts || []).filter((a) =>
        ['checking', 'savings', 'cd'].includes(a.type)
      ),
    [selectedUser]
  );

  const eligiblePurchases = useMemo(() => {
    if (!selectedUser) return [];
    const openIds = new Set(
      (selectedUser.disputes || [])
        .filter((d) => d.status === 'open')
        .map((d) => d.transactionId)
    );
    return selectedUser.accounts
      .filter((a) => a.type === 'credit-card')
      .flatMap((card) =>
        (card.transactions || [])
          .filter((tx) => tx.amount > 0 && !openIds.has(tx.id))
          .slice(0, 40)
          .map((tx) => ({
            value: `${card.id}|${tx.id}`,
            label: `${card.name} · ${tx.description} · ${fmtMoneyFull(tx.amount)} (${fmtDateShort(tx.date)})`,
          }))
      );
  }, [selectedUser]);

  const displayedDisputes: GlobalDispute[] = useMemo(() => {
    if (disputeScope === 'global' || !selectedUser) return globalDisputes;
    return (selectedUser.disputes || []).map((d) => ({
      ...d,
      userId: selectedUser.id,
      username: selectedUser.username,
      fullName: selectedUser.fullName,
    }));
  }, [disputeScope, globalDisputes, selectedUser]);

  return (
    <div className="space-y-5">
      {/* Active Customer Switcher */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[13.5px] font-semibold text-gray-900 dark:text-white">
            Operations Target Customer
          </p>
          <p className="text-[12px] text-gray-500 dark:text-gray-400">
            Transfers, payees, and scheduled items apply to the selected test customer (no real payment rails)
          </p>
        </div>
        <SelectInput
          aria-label="Operations customer"
          value={selectedUser?.id || ''}
          onChange={(e) => e.target.value && onSelectUser(e.target.value)}
          className="min-w-[260px]"
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.fullName} (@{u.username})
            </option>
          ))}
        </SelectInput>
      </Card>

      {/* Send Money from Limited Admin's Linked Checking Account */}
      {!isReadOnly && onSendFromChecking && linkedCheckingAccounts.length > 0 && (
        <Card className="p-5 border-t-[3px] border-t-[#12B76A]">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100 dark:border-gray-800">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15.5px] font-semibold text-gray-900 dark:text-white">
                  Send Money from Your Checking Account
                </h3>
                <Badge tone="success">Linked Checking</Badge>
              </div>
              <p className="mt-0.5 text-[12px] text-gray-500 dark:text-gray-400">
                Transfer funds directly from your linked personal checking balance to an assigned customer&apos;s deposit account. Both transaction histories update automatically.
              </p>
            </div>
          </div>

          {!selectedUser || depositAccounts.length === 0 ? (
            <p className="mt-4 text-[12.5px] text-gray-500 dark:text-gray-400">
              {!selectedUser
                ? 'Create or select an assigned customer with a checking, savings, or CD account to send funds.'
                : `Open a checking, savings, or CD account for ${selectedUser.fullName} before sending funds.`}
            </p>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const amountNum = Number(sendAmt);
                if (!selectedUser || !sendFromAcctId || !sendToAcctId || !Number.isFinite(amountNum) || amountNum <= 0) {
                  return;
                }
                const ok = await onSendFromChecking({
                  userId: selectedUser.id,
                  fromAccountId: sendFromAcctId,
                  toAccountId: sendToAcctId,
                  amount: amountNum,
                  memo: sendMemo.trim(),
                });
                if (ok) {
                  setSendAmt('');
                  setSendMemo('');
                }
              }}
              className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
            >
              <label className="block lg:col-span-2">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  From Your Checking Account
                </span>
                <SelectInput
                  value={sendFromAcctId}
                  onChange={(e) => setSendFromAcctId(e.target.value)}
                  className="w-full"
                >
                  {linkedCheckingAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} (•••• {a.mask}) · {fmtMoneyFull(a.balance)}
                    </option>
                  ))}
                </SelectInput>
              </label>
              <label className="block lg:col-span-2">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  To {selectedUser.fullName} (@{selectedUser.username})
                </span>
                <SelectInput
                  value={sendToAcctId}
                  onChange={(e) => setSendToAcctId(e.target.value)}
                  className="w-full"
                >
                  {depositAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} (•••• {a.mask}) · {fmtMoneyFull(a.balance)}
                    </option>
                  ))}
                </SelectInput>
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Amount ($)
                </span>
                <TextInput
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="2500.00"
                  value={sendAmt}
                  onChange={(e) => setSendAmt(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Memo (optional)
                </span>
                <TextInput
                  placeholder="e.g. Client payout"
                  value={sendMemo}
                  onChange={(e) => setSendMemo(e.target.value)}
                />
              </label>
              <div className="lg:col-span-6 flex justify-end">
                <Btn type="submit" variant="primary" disabled={busy}>
                  <Send className="w-3.5 h-3.5" /> Send from Checking
                </Btn>
              </div>
            </form>
          )}
        </Card>
      )}

      {/* Batch Engine: Executable Scheduled Payments & Month-End Statement Close (Super Admin only) */}
      {canRunBatchEngines && (
        <Card className="p-5 border-t-[3px] border-t-[#117ACA]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[15.5px] font-semibold text-gray-900 dark:text-white">
                  Batch Scheduled Processing &amp; Month-End Statement Close Engine
                </h3>
                <Badge tone="primary">Super Admin Engine</Badge>
              </div>
              <p className="mt-0.5 text-[12px] text-gray-500 dark:text-gray-400">
                Execute due or upcoming scheduled bills/transfers onto account ledgers, credit monthly Savings &amp; CD APY interest, cut credit-card statement balances, and award Ultimate Rewards® points.
              </p>
            </div>
            {!isReadOnly && (
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-[12px] text-gray-600 dark:text-gray-300 cursor-pointer">
                  <Checkbox
                    checked={schedAllowOverdraft}
                    onChange={(e) => setSchedAllowOverdraft(e.target.checked)}
                  />
                  Allow overdraft
                </label>
                {selectedUser && onProcessScheduled && (
                  <Btn
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void onProcessScheduled({
                        userId: selectedUser.id,
                        forceAll: true,
                        allowOverdraft: schedAllowOverdraft,
                      })
                    }
                  >
                    <Play className="w-3.5 h-3.5 text-[#12B76A]" /> Execute {selectedUser.fullName.split(' ')[0]}&apos;s Schedules
                  </Btn>
                )}
                {selectedUser && onRunMonthEndClose && (
                  <Btn
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void onRunMonthEndClose({ userId: selectedUser.id })}
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#117ACA]" /> Month-End Close ({selectedUser.fullName.split(' ')[0]})
                  </Btn>
                )}
                {onRunMonthEndClose && (
                  <Btn
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void onRunMonthEndClose({})}
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Bank-Wide Month-End Close
                  </Btn>
                )}
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Row 0: Zelle®, Wire Transfers & QuickDeposit℠ Check Deposit (matching Customer Pay & Transfer) */}
      <Card className="p-5 border-t-[3px] border-t-[#1A4488]">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100 dark:border-gray-800">
          <div>
            <h3 className="text-[15.5px] font-semibold text-gray-900 dark:text-white">
              Zelle®, Wire Transfers &amp; QuickDeposit℠ Simulator
            </h3>
            <p className="text-[12px] text-gray-500 dark:text-gray-400">
              Post incoming or outgoing Zelle® payments, domestic/international wires, or mobile check deposits directly onto customer deposit accounts
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 p-0.5 bg-gray-50 dark:bg-white/5">
            <button
              type="button"
              onClick={() => {
                setRailMode('zelle');
                setRailCounterparty('Jordan Taylor');
                setRailMemo('Rent split');
              }}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                railMode === 'zelle'
                  ? 'bg-white dark:bg-gray-800 text-[#6D1ED4] shadow-sm'
                  : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              <ZelleLogo className="h-3.5 w-auto" />
              <span>Zelle®</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRailMode('wire');
                setRailCounterparty('JPMorgan Private Bank Escrow');
                setRailMemo('Domestic Fedwire Ref #88412');
              }}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                railMode === 'wire'
                  ? 'bg-white dark:bg-gray-800 text-[#1A4488] shadow-sm'
                  : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Wire Transfer</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRailMode('deposit');
                setRailDirection('in');
                setRailCounterparty('Check #1094');
                setRailMemo('Chase QuickDeposit℠ Mobile Check');
              }}
              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                railMode === 'deposit'
                  ? 'bg-white dark:bg-gray-800 text-[#1A4488] shadow-sm'
                  : 'text-gray-600 dark:text-gray-300'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>QuickDeposit℠</span>
            </button>
          </div>
        </div>

        {!selectedUser || depositAccounts.length === 0 ? (
          <p className="mt-4 text-[12.5px] text-gray-500">
            Select a customer with a checking or savings account to simulate Zelle®, Wires, or QuickDeposit℠.
          </p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const targetAcct = railAccountId || depositAccounts[0]?.id;
              if (!targetAcct) return;
              const raw = Math.abs(Number(railAmount) || 0);
              if (raw <= 0) return;
              const effectiveIn = railMode === 'deposit' ? true : railDirection === 'in';
              const signed = effectiveIn ? raw : -raw;
              const desc =
                railMode === 'zelle'
                  ? `Zelle® ${effectiveIn ? 'payment from' : 'payment to'} ${railCounterparty}${railMemo ? ` — ${railMemo}` : ''}`
                  : railMode === 'wire'
                  ? `${effectiveIn ? 'Incoming Wire —' : 'Outgoing Wire —'} ${railCounterparty}${railMemo ? ` (${railMemo})` : ''}`
                  : `Chase QuickDeposit℠ — ${railCounterparty}${railMemo ? ` (${railMemo})` : ''}`;
              const cat =
                railMode === 'zelle' ? 'Zelle' : railMode === 'wire' ? 'Transfer' : 'Income';

              const ok = await onCreateLedgerEntry({
                userId: selectedUser.id,
                accountId: targetAcct,
                description: desc,
                amount: signed,
                category: cat,
                date: inputDate(0),
                status: 'posted',
              });
              if (ok) setRailAmount('');
            }}
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Deposit Account
              </span>
              <SelectInput
                value={railAccountId || depositAccounts[0]?.id || ''}
                onChange={(e) => setRailAccountId(e.target.value)}
                className="w-full"
              >
                {depositAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({fmtMoneyFull(a.balance)})
                  </option>
                ))}
              </SelectInput>
            </label>
            {railMode !== 'deposit' && (
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Direction
                </span>
                <SelectInput
                  value={railDirection}
                  onChange={(e) => setRailDirection(e.target.value as 'in' | 'out')}
                  className="w-full"
                >
                  <option value="in">Incoming (+ Credit)</option>
                  <option value="out">Outgoing (− Debit)</option>
                </SelectInput>
              </label>
            )}
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                {railMode === 'zelle'
                  ? 'Recipient / Sender'
                  : railMode === 'wire'
                  ? 'Beneficiary / Originating Bank'
                  : 'Check Reference'}
              </span>
              <TextInput
                value={railCounterparty}
                onChange={(e) => setRailCounterparty(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Amount ($)
              </span>
              <TextInput
                type="number"
                min="0.01"
                step="0.01"
                value={railAmount}
                onChange={(e) => setRailAmount(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Memo / Reference
              </span>
              <TextInput value={railMemo} onChange={(e) => setRailMemo(e.target.value)} />
            </label>
            <Btn type="submit" variant="primary" disabled={busy || isReadOnly || !railAmount}>
              <Send className="w-3.5 h-3.5" />
              Post {railMode === 'zelle' ? 'Zelle®' : railMode === 'wire' ? 'Wire' : 'Check Deposit'}
            </Btn>
          </form>
        )}
      </Card>

      {/* Row 1: Simulated Internal / Debt Transfer + Payees Manager */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-6 p-5">
          <CardHeader
            title="Test Account / Debt Transfer"
            subtitle="Reconciles both source deposit balance and destination deposit, card, or loan ledger"
            action={<ArrowRightLeft className="w-4 h-4 text-[#0060F0]" />}
          />
          {!selectedUser || depositAccounts.length === 0 ? (
            <p className="mt-4 text-[12.5px] text-gray-500">
              Select a customer with at least one deposit account to run transfers.
            </p>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await onTransfer({
                  fromAccountId: fromId,
                  toAccountId: toId,
                  amount: Number(transferAmt),
                  description: transferDesc.trim() || 'Customer transfer',
                  transferType,
                });
                if (ok) setTransferAmt('');
              }}
              className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  From Deposit Account
                </span>
                <SelectInput
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                  className="w-full"
                >
                  {depositAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({fmtMoneyFull(a.balance)})
                    </option>
                  ))}
                </SelectInput>
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  To Account / Card / Loan
                </span>
                <SelectInput
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                  className="w-full"
                >
                  {selectedUser.accounts
                    .filter((a) => a.id !== fromId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({fmtMoneyFull(a.balance)})
                      </option>
                    ))}
                </SelectInput>
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Amount ($)
                </span>
                <TextInput
                  type="number"
                  min="0.01"
                  step="0.01"
                  placeholder="250.00"
                  value={transferAmt}
                  onChange={(e) => setTransferAmt(e.target.value)}
                  required
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Transfer type
                </span>
                <SelectInput
                  value={transferType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setTransferType(nextType);
                    const match = transferTypeOptions.find((option) => option.value === nextType);
                    setTransferDesc(match?.label || 'Customer transfer');
                  }}
                  className="w-full"
                >
                  {transferTypeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </SelectInput>
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Memo / Ledger Label
                </span>
                <TextInput
                  value={transferDesc}
                  onChange={(e) => setTransferDesc(e.target.value)}
                  required
                />
              </label>
              {(() => {
                const src = depositAccounts.find((a) => a.id === fromId);
                const amtNum = Number(transferAmt);
                if (!canOverdraft || !src || !Number.isFinite(amtNum) || amtNum <= 0 || amtNum <= Number(src.balance || 0)) {
                  return null;
                }
                return (
                  <div className="sm:col-span-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-800 flex items-center justify-between gap-2">
                    <span>
                      Super Admin overdraft: <strong>{src.name}</strong> will move from{' '}
                      <strong>{fmtMoneyFull(src.balance)}</strong> to{' '}
                      <strong>{fmtMoneyFull(Number(src.balance || 0) - amtNum)}</strong>.
                    </span>
                    <Badge tone="error">Overdraft</Badge>
                  </div>
                );
              })()}
              <div className="sm:col-span-2 flex justify-end pt-1">
                <Btn
                  type="submit"
                  variant="primary"
                  disabled={busy || isReadOnly || !toId || !transferAmt}
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  Post Test Transfer
                </Btn>
              </div>
            </form>
          )}
        </Card>

        {/* Bill-Pay Payees */}
        <Card className="xl:col-span-6 p-5">
          <CardHeader
            title="Bill-Pay Payees"
            subtitle={`Registered payees for ${selectedUser?.fullName || 'customer'}`}
          />
          {!isReadOnly && selectedUser && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await onCreatePayee({
                  name: payeeName.trim(),
                  accountNumber: payeeAcct.trim(),
                  category: payeeCat,
                });
                if (ok) {
                  setPayeeName('');
                  setPayeeAcct('');
                }
              }}
              className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
            >
              <TextInput
                placeholder="Payee name (e.g. ConEd)"
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                required
              />
              <TextInput
                placeholder="Acct ref (•••• 4821)"
                value={payeeAcct}
                onChange={(e) => setPayeeAcct(e.target.value)}
                required
              />
              <SelectInput
                value={payeeCat}
                onChange={(e) => setPayeeCat(e.target.value)}
                className="w-full"
              >
                <option value="Utilities">Utilities</option>
                <option value="Rent">Rent</option>
                <option value="Insurance">Insurance</option>
                <option value="Credit card">Credit card</option>
                <option value="Other">Other</option>
              </SelectInput>
              <Btn type="submit" variant="primary" size="sm" disabled={busy}>
                <Plus className="w-3.5 h-3.5" /> Add Payee
              </Btn>
            </form>
          )}

          <ul className="mt-4 divide-y divide-gray-100 dark:divide-gray-800 max-h-[210px] overflow-y-auto admin-scroll">
            {(selectedUser?.payees || []).length === 0 ? (
              <li className="py-5 text-center text-[12.5px] text-gray-400">
                No bill-pay payees configured on this profile.
              </li>
            ) : (
              (selectedUser?.payees || []).map((p) => (
                <li key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-semibold text-gray-800 dark:text-gray-100">
                      {p.name}
                    </p>
                    <p className="text-[11.5px] text-gray-500">
                      {p.accountNumber} · {p.category}
                    </p>
                  </div>
                  {!isReadOnly && (
                    <div className="flex items-center gap-1">
                      <Btn variant="ghost" size="xs" onClick={() => setEditingPayee(p)}>
                        <Pencil className="w-3.5 h-3.5" />
                      </Btn>
                      <Btn
                        variant="ghost"
                        size="xs"
                        disabled={busy}
                        onClick={() => void onDeletePayee(p.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#F04438]" />
                      </Btn>
                    </div>
                  )}
                </li>
              ))
            )}
          </ul>
        </Card>
      </div>

      {/* Row 2: Scheduled Payments Manager */}
      <Card className="p-5">
        <CardHeader
          title="Scheduled Payments & Recurring Instructions"
          subtitle="Create, pause, resume, edit, or cancel test scheduled transfers and bill payments"
          action={<CalendarClock className="w-4 h-4 text-[#0060F0]" />}
        />
        {!isReadOnly && selectedUser && selectedUser.accounts.length > 0 && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await onCreateSchedule({
                kind: schedKind,
                label: schedLabel.trim(),
                fromAccountId: schedFromId,
                toAccountId: schedKind !== 'bill' && schedTargetId ? schedTargetId : undefined,
                payeeId: schedKind === 'bill' ? schedPayeeId : undefined,
                amount: Number(schedAmt),
                date: new Date(`${schedDate}T12:00:00`).toISOString(),
                frequency: schedFreq,
              });
              if (ok) {
                setSchedLabel('');
                setSchedAmt('');
              }
            }}
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 items-end"
          >
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Kind
              </span>
              <SelectInput
                value={schedKind}
                onChange={(e) => setSchedKind(e.target.value as typeof schedKind)}
                className="w-full"
              >
                <option value="bill">Bill Pay</option>
                <option value="transfer">Transfer</option>
                <option value="card">Card Payment</option>
                <option value="loan">Loan Payment</option>
              </SelectInput>
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Label
              </span>
              <TextInput
                placeholder="ConEd Autopay"
                value={schedLabel}
                onChange={(e) => setSchedLabel(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                From Account
              </span>
              <SelectInput
                value={schedFromId}
                onChange={(e) => setSchedFromId(e.target.value)}
                className="w-full"
              >
                {selectedUser.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </SelectInput>
            </label>
            {schedKind === 'bill' ? (
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Payee
                </span>
                <SelectInput
                  value={schedPayeeId}
                  onChange={(e) => setSchedPayeeId(e.target.value)}
                  className="w-full"
                >
                  {(selectedUser.payees || []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </SelectInput>
              </label>
            ) : (
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Destination
                </span>
                <SelectInput
                  value={schedTargetId}
                  onChange={(e) => setSchedTargetId(e.target.value)}
                  className="w-full"
                >
                  <option value="">None</option>
                  {selectedUser.accounts
                    .filter((a) => a.id !== schedFromId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </SelectInput>
              </label>
            )}
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Amount ($)
              </span>
              <TextInput
                type="number"
                min="0.01"
                step="0.01"
                value={schedAmt}
                onChange={(e) => setSchedAmt(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Next Date
              </span>
              <TextInput
                type="date"
                value={schedDate}
                onChange={(e) => setSchedDate(e.target.value)}
                required
              />
            </label>
            <div className="flex gap-1.5 items-end">
              <SelectInput
                aria-label="Schedule frequency"
                value={schedFreq}
                onChange={(e) => setSchedFreq(e.target.value as 'once' | 'monthly')}
              >
                <option value="monthly">Monthly</option>
                <option value="once">Once</option>
              </SelectInput>
              <Btn
                type="submit"
                variant="primary"
                disabled={busy || (schedKind === 'bill' && (selectedUser.payees || []).length === 0)}
              >
                <Plus className="w-4 h-4" />
              </Btn>
            </div>
          </form>
        )}

        <div className="mt-4">
          {(selectedUser?.scheduledPayments || []).length === 0 ? (
            <p className="text-[12.5px] text-gray-400 py-4 text-center">
              No scheduled payments on {selectedUser?.fullName || 'this profile'}.
            </p>
          ) : (
            <TableShell>
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-white/[0.02]">
                  <Th>Instruction</Th>
                  <Th>Kind</Th>
                  <Th>Next Date / Cadence</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Amount</Th>
                  {!isReadOnly && <Th className="text-right">Controls</Th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800/70">
                {(selectedUser?.scheduledPayments || []).map((sp) => (
                  <tr key={sp.id}>
                    <Td className="font-semibold text-gray-900 dark:text-white">{sp.label}</Td>
                    <Td>
                      <Badge tone="neutral">{sp.kind}</Badge>
                    </Td>
                    <Td className="text-[12px]">
                      {fmtDateShort(sp.date)} · {sp.frequency}
                    </Td>
                    <Td>
                      <Badge
                        tone={
                          sp.status === 'scheduled'
                            ? 'success'
                            : sp.status === 'paused'
                            ? 'warning'
                            : 'neutral'
                        }
                      >
                        {sp.status}
                      </Badge>
                    </Td>
                    <Td className="text-right font-semibold tabular-nums">
                      {fmtMoneyFull(sp.amount)}
                    </Td>
                    {!isReadOnly && (
                      <Td className="text-right">
                        <div className="inline-flex items-center gap-1">
                          {sp.status === 'scheduled' && canRunBatchEngines && onProcessScheduled && selectedUser && (
                            <Btn
                              variant="secondary"
                              size="xs"
                              disabled={busy}
                              onClick={() =>
                                void onProcessScheduled({
                                  userId: selectedUser.id,
                                  paymentId: sp.id,
                                  forceAll: true,
                                  allowOverdraft: schedAllowOverdraft,
                                })
                              }
                              title="Execute this scheduled payment immediately"
                            >
                              Run Now
                            </Btn>
                          )}
                          <Btn variant="ghost" size="xs" onClick={() => setEditingSched(sp)}>
                            <Pencil className="w-3.5 h-3.5" />
                          </Btn>
                          <Btn
                            variant="ghost"
                            size="xs"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateSchedule(sp.id, {
                                status: sp.status === 'paused' ? 'scheduled' : 'paused',
                              })
                            }
                            title={sp.status === 'paused' ? 'Resume' : 'Pause'}
                          >
                            {sp.status === 'paused' ? (
                              <Play className="w-3.5 h-3.5 text-[#12B76A]" />
                            ) : (
                              <Pause className="w-3.5 h-3.5 text-[#F79009]" />
                            )}
                          </Btn>
                          <Btn
                            variant="ghost"
                            size="xs"
                            disabled={busy}
                            onClick={() => void onUpdateSchedule(sp.id, { status: 'cancelled' })}
                            title="Cancel schedule"
                          >
                            <XCircle className="w-3.5 h-3.5 text-gray-400" />
                          </Btn>
                          <Btn
                            variant="ghost"
                            size="xs"
                            disabled={busy}
                            onClick={() => void onDeleteSchedule(sp.id)}
                          >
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
        </div>
      </Card>

      {/* Row 3: Card Disputes & Simulated Refunds */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[15.5px] font-semibold text-gray-900 dark:text-white">
              Card Disputes &amp; Test Chargeback Refunds
            </h3>
            <p className="text-[12px] text-gray-500 dark:text-gray-400 mt-0.5">
              Issuing a test refund posts a card-credit transaction, reduces the card balance, and resolves the dispute
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-white/5 p-0.5">
            <button
              type="button"
              onClick={() => setDisputeScope('global')}
              className={`px-3 py-1 rounded-md text-[12px] font-semibold cursor-pointer ${
                disputeScope === 'global'
                  ? 'bg-white dark:bg-[#0060F0] text-[#0060F0] dark:text-white shadow-xs'
                  : 'text-gray-500'
              }`}
            >
              All Customers ({globalDisputes.length})
            </button>
            <button
              type="button"
              onClick={() => setDisputeScope('customer')}
              className={`px-3 py-1 rounded-md text-[12px] font-semibold cursor-pointer ${
                disputeScope === 'customer'
                  ? 'bg-white dark:bg-[#0060F0] text-[#0060F0] dark:text-white shadow-xs'
                  : 'text-gray-500'
              }`}
            >
              {selectedUser?.fullName.split(' ')[0] || 'Selected'} (
              {(selectedUser?.disputes || []).length})
            </button>
          </div>
        </div>

        {/* Open new dispute on selected customer */}
        {!isReadOnly && selectedUser && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!disputePurchase) return;
              const [accountId, transactionId] = disputePurchase.split('|');
              const ok = await onOpenDispute({
                accountId,
                transactionId,
                reason: disputeReason.trim(),
              });
              if (ok) setDisputePurchase('');
            }}
            className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end rounded-xl bg-gray-50 dark:bg-white/[0.03] p-3.5 border border-gray-100 dark:border-gray-800"
          >
            <label className="block sm:col-span-6">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Open Dispute for {selectedUser.fullName} — Eligible Card Purchase
              </span>
              <SelectInput
                value={disputePurchase}
                onChange={(e) => setDisputePurchase(e.target.value)}
                className="w-full"
              >
                <option value="">Choose card purchase…</option>
                {eligiblePurchases.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </SelectInput>
            </label>
            <label className="block sm:col-span-4">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                Dispute Reason
              </span>
              <TextInput
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                required
              />
            </label>
            <div className="sm:col-span-2">
              <Btn
                type="submit"
                variant="primary"
                className="w-full"
                disabled={busy || !disputePurchase}
              >
                <Plus className="w-4 h-4" /> Open Case
              </Btn>
            </div>
          </form>
        )}

        <div className="mt-4">
          {displayedDisputes.length === 0 ? (
            <EmptyState
              icon={<AlertTriangle className="w-5 h-5" />}
              title="No card disputes in this view"
              detail="Open a test dispute above on any customer card purchase to test chargeback resolution and card-credit refunds."
            />
          ) : (
            <TableShell>
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-white/[0.02]">
                  <Th>Customer</Th>
                  <Th>Merchant / Purchase</Th>
                  <Th>Reason</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Amount</Th>
                  {!isReadOnly && <Th className="text-right">Resolution</Th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800/70">
                {displayedDisputes.map((d) => (
                  <tr key={`${d.userId}-${d.id}`}>
                    <Td>
                      <p className="font-medium text-gray-900 dark:text-white text-[12.5px]">
                        {d.fullName}
                      </p>
                      <p className="text-[11px] text-gray-400">@{d.username}</p>
                    </Td>
                    <Td>
                      <p className="font-semibold text-gray-800 dark:text-gray-100">
                        {d.description}
                      </p>
                      <p className="text-[11px] text-gray-400">{fmtDateTime(d.createdAt)}</p>
                    </Td>
                    <Td className="max-w-[240px] truncate">{d.reason}</Td>
                    <Td>
                      <Badge
                        tone={
                          d.status === 'open'
                            ? 'warning'
                            : d.status === 'resolved'
                            ? 'success'
                            : 'error'
                        }
                      >
                        {d.status}
                      </Badge>
                    </Td>
                    <Td className="text-right font-semibold tabular-nums">
                      {fmtMoneyFull(d.amount)}
                    </Td>
                    {!isReadOnly && (
                      <Td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <SelectInput
                            aria-label="Dispute status"
                            value={d.status}
                            disabled={busy}
                            onChange={(e) =>
                              void onSetDisputeStatus(
                                d.userId,
                                d.id,
                                e.target.value as 'open' | 'resolved' | 'denied'
                              )
                            }
                            className="py-1 text-[11.5px]"
                          >
                            <option value="open">Open</option>
                            <option value="resolved">Resolved</option>
                            <option value="denied">Denied</option>
                          </SelectInput>
                          {d.status === 'open' && (
                            <Btn
                              variant="success"
                              size="xs"
                              disabled={busy}
                              onClick={() => void onIssueRefund(d.userId, d.id)}
                            >
                              Issue Refund
                            </Btn>
                          )}
                        </div>
                      </Td>
                    )}
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
        </div>
      </Card>

      {/* Edit Payee Modal */}
      <Modal
        open={!!editingPayee}
        onClose={() => setEditingPayee(null)}
        title="Edit Bill-Pay Payee"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setEditingPayee(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy}
              onClick={async () => {
                if (!editingPayee) return;
                const ok = await onUpdatePayee(editingPayee.id, {
                  name: editingPayee.name,
                  accountNumber: editingPayee.accountNumber,
                  category: editingPayee.category,
                });
                if (ok) setEditingPayee(null);
              }}
            >
              Save Payee
            </Btn>
          </>
        }
      >
        {editingPayee && (
          <div className="space-y-3">
            <label className="block">
              <span className="block text-[12px] font-medium mb-1">Payee Name</span>
              <TextInput
                value={editingPayee.name}
                onChange={(e) => setEditingPayee({ ...editingPayee, name: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="block text-[12px] font-medium mb-1">Account Reference</span>
              <TextInput
                value={editingPayee.accountNumber}
                onChange={(e) =>
                  setEditingPayee({ ...editingPayee, accountNumber: e.target.value })
                }
              />
            </label>
            <label className="block">
              <span className="block text-[12px] font-medium mb-1">Category</span>
              <TextInput
                value={editingPayee.category}
                onChange={(e) => setEditingPayee({ ...editingPayee, category: e.target.value })}
              />
            </label>
          </div>
        )}
      </Modal>

      {/* Edit Schedule Modal */}
      <Modal
        open={!!editingSched}
        onClose={() => setEditingSched(null)}
        title="Edit Scheduled Payment"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setEditingSched(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy}
              onClick={async () => {
                if (!editingSched) return;
                const ok = await onUpdateSchedule(editingSched.id, {
                  label: editingSched.label,
                  amount: Number(editingSched.amount),
                  date: new Date(`${editingSched.date.slice(0, 10)}T12:00:00`).toISOString(),
                  frequency: editingSched.frequency,
                });
                if (ok) setEditingSched(null);
              }}
            >
              Save Schedule
            </Btn>
          </>
        }
      >
        {editingSched && (
          <div className="space-y-3">
            <label className="block">
              <span className="block text-[12px] font-medium mb-1">Label</span>
              <TextInput
                value={editingSched.label}
                onChange={(e) => setEditingSched({ ...editingSched, label: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="block text-[12px] font-medium mb-1">Amount ($)</span>
              <TextInput
                type="number"
                step="0.01"
                value={String(editingSched.amount)}
                onChange={(e) =>
                  setEditingSched({ ...editingSched, amount: Number(e.target.value) })
                }
              />
            </label>
            <label className="block">
              <span className="block text-[12px] font-medium mb-1">Next Date</span>
              <TextInput
                type="date"
                value={editingSched.date.slice(0, 10)}
                onChange={(e) => setEditingSched({ ...editingSched, date: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="block text-[12px] font-medium mb-1">Frequency</span>
              <SelectInput
                value={editingSched.frequency}
                onChange={(e) =>
                  setEditingSched({
                    ...editingSched,
                    frequency: e.target.value as 'once' | 'monthly',
                  })
                }
                className="w-full"
              >
                <option value="monthly">Monthly</option>
                <option value="once">Once</option>
              </SelectInput>
            </label>
          </div>
        )}
      </Modal>
    </div>
  );
};

/* ============================== 2. AUDIT LOG TAB =========================== */
export { AuditTrailTab as AuditTab } from './AuditTrailTab';

/* ====================== 3. SETTINGS, STAFF & BACKUP TAB ==================== */

interface SettingsProps {
  settings: SimulatorSettings;
  onChangeSettings: (s: SimulatorSettings) => void;
  onSaveSettings: () => Promise<void>;
  adminAccounts: AdminAccountRow[];
  users: AdminUserRow[];
  currentAdminUsername: string;
  isReadOnly: boolean;
  /** Resolved Super Administrator access of the signed-in operator. */
  superAccess: SuperAccess;
  busy: boolean;
  system: OverviewAnalytics['system'] | undefined;
  onCreateAdmin: (payload: {
    username: string;
    fullName: string;
    password: string;
    role: 'admin' | 'auditor';
    createCustomerProfile?: boolean;
    email?: string;
    superAdmin?: boolean;
    superPrivileges?: AdminSuperPrivileges;
  }) => Promise<boolean>;
  onUpdateAdmin: (
    admin: AdminAccountRow,
    patch: {
      supportContact?: { email: string; phone: string };
      username?: string;
      fullName?: string;
      lockMessage?: string;
      role?: 'admin' | 'auditor';
      status?: 'active' | 'disabled';
      password?: string;
      permissions?: { createUsers: boolean; generateActivity: boolean; sendMessages: boolean };
      capabilities?: AdminCapabilities;
      superAdmin?: boolean;
      superPrivileges?: AdminSuperPrivileges;
      away?: boolean;
      coverageAdminId?: string | null;
      replacementAdminId?: string | null;
    }
  ) => Promise<boolean>;
  onDeleteAdmin: (admin: AdminAccountRow, replacementAdminId?: string | null) => Promise<boolean>;
  onLinkCustomer: (
    admin: AdminAccountRow,
    payload:
      | { mode: 'create'; email: string }
      | { mode: 'existing'; userId: string; passwordSource: 'admin' | 'customer' }
  ) => Promise<boolean>;
  onReassignCustomers: (admin: AdminAccountRow, replacementAdminId: string | null) => Promise<boolean>;
  onInspectAdminCustomers: (adminId: string) => void;
  onOpenLinkedCustomer: (userId: string) => void;
  onChangeOwnPassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  onRevokeSuperAdminSessions: () => Promise<void>;
  onDownloadBackup: () => Promise<void>;
  onRestoreBackup: (file: File, confirmText: string, restoreAdmins: boolean) => Promise<boolean>;
  onResetSimulator: (confirmText: string) => Promise<boolean>;
}

const CAPABILITY_LABELS: { key: keyof AdminCapabilities; label: string; detail: string }[] = [
  { key: 'manageAccounts', label: 'Accounts & payments', detail: 'Create/edit/lock accounts, transfers, payees, and schedules' },
  { key: 'editLedger', label: 'Edit ledger entries', detail: 'Add, edit, and delete individual account transactions' },
  { key: 'impersonateUsers', label: 'Preview as customer', detail: 'Open customer impersonation sessions' },
  { key: 'manageCustomerAccess', label: 'Customer profile & access', detail: 'Edit profiles/JSON, reset passwords, suspend, bulk-manage, delete' },
  { key: 'manageDisputes', label: 'Disputes & refunds', detail: 'Open/update card disputes and issue simulated refunds' },
  { key: 'publishNotices', label: 'Dashboard notices', detail: 'Publish or clear custom customer dashboard banners' },
];

export const SettingsTab: React.FC<SettingsProps> = ({
  settings,
  onChangeSettings,
  onSaveSettings,
  adminAccounts,
  users,
  currentAdminUsername,
  isReadOnly,
  superAccess,
  busy,
  system,
  onCreateAdmin,
  onUpdateAdmin,
  onDeleteAdmin,
  onLinkCustomer,
  onReassignCustomers,
  onInspectAdminCustomers,
  onOpenLinkedCustomer,
  onChangeOwnPassword,
  onRevokeSuperAdminSessions,
  onDownloadBackup,
  onRestoreBackup,
  onResetSimulator,
}) => {
  const [staffUser, setStaffUser] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffPwd, setStaffPwd] = useState('');
  const [staffRole, setStaffRole] = useState<'admin' | 'auditor'>('admin');
  const [createLinkedCustomer, setCreateLinkedCustomer] = useState(true);
  const [staffEmail, setStaffEmail] = useState('');
  const [staffSuperAdmin, setStaffSuperAdmin] = useState(false);

  // Modals
  const [ownPwdOpen, setOwnPwdOpen] = useState(false);
  const [curPwd, setCurPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');

  const [resetStaffTarget, setResetStaffTarget] = useState<AdminAccountRow | null>(null);
  const [resetStaffPwd, setResetStaffPwd] = useState('');
  const [editStaff, setEditStaff] = useState<AdminAccountRow | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editName, setEditName] = useState('');
  const [lockStaff, setLockStaff] = useState<AdminAccountRow | null>(null);
  const [lockMode, setLockMode] = useState<'disable' | 'edit'>('disable');
  const [lockMessage, setLockMessage] = useState('');
  const [lockReassignChoice, setLockReassignChoice] = useState<'keep' | string>('keep');
  const [lockCoverageId, setLockCoverageId] = useState('');
  const [supportStaff, setSupportStaff] = useState<AdminAccountRow | null>(null);
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');

  const [capStaff, setCapStaff] = useState<AdminAccountRow | null>(null);
  const [capDraft, setCapDraft] = useState<AdminCapabilities>(DEFAULT_ADMIN_CAPABILITIES);

  const [superStaff, setSuperStaff] = useState<AdminAccountRow | null>(null);
  const [superFullDraft, setSuperFullDraft] = useState(false);
  const [superDraft, setSuperDraft] = useState<AdminSuperPrivileges>(DEFAULT_ADMIN_SUPER_PRIVILEGES);

  const [deleteStaffTarget, setDeleteStaffTarget] = useState<AdminAccountRow | null>(null);
  const [deleteReplacementId, setDeleteReplacementId] = useState('');

  const [reassignStaffTarget, setReassignStaffTarget] = useState<AdminAccountRow | null>(null);
  const [reassignReplacementId, setReassignReplacementId] = useState('');

  const [linkStaffTarget, setLinkStaffTarget] = useState<AdminAccountRow | null>(null);
  const [linkMode, setLinkMode] = useState<'create' | 'existing'>('create');
  const [linkEmail, setLinkEmail] = useState('');
  const [linkExistingUserId, setLinkExistingUserId] = useState('');
  const [linkPasswordSource, setLinkPasswordSource] = useState<'admin' | 'customer'>('admin');

  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreConfirm, setRestoreConfirm] = useState('');
  const [restoreAdmins, setRestoreAdmins] = useState(false);

  const [resetSimOpen, setResetSimOpen] = useState(false);
  const [resetSimConfirm, setResetSimConfirm] = useState('');

  const isRootProtected = adminAccounts.some(
    (a) => a.protected && a.username.toLowerCase() === currentAdminUsername.toLowerCase()
  );

  /* Super Administrator access of the signed-in operator. */
  const isRoot = superAccess.isRoot;
  // Only the environment root may grant or change Super Administrator access — never another admin,
  // not even one that holds full delegated access.
  const canGrantSuperAccess = isRoot;
  const canManageStaff = hasSuperPrivilege(superAccess, 'manageStaff');
  const canManageSettings = hasSuperPrivilege(superAccess, 'manageSettings');
  const canBackupRestore = hasSuperPrivilege(superAccess, 'backupRestore');
  const canSeeTelemetry = hasSuperPrivilege(superAccess, 'fullAudit');

  const unlinkedActiveCustomers = useMemo(
    () => users.filter((u) => u.status === 'active' && !u.linkedAdminId),
    [users]
  );

  const replacementChoicesFor = (excludeAdminId?: string) =>
    adminAccounts.filter(
      (a) => !a.protected && a.status === 'active' && a.role === 'admin' && a.id !== excludeAdminId
    );

  return (
    <div className="space-y-5">
      {/* Row 1: Access Controls + Live Runtime Telemetry */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {canManageSettings && (
        <Card className="xl:col-span-6 p-5">
          <CardHeader
            title="Access Guardrails"
            subtitle="Server-enforced public customer enrollment & password recovery controls"
            action={<LockKeyhole className="w-4 h-4 text-[#0060F0]" />}
          />
          <div className="mt-4 space-y-3">
            <label className="flex items-start gap-3 rounded-xl border border-gray-200 dark:border-gray-800 p-3.5 cursor-pointer">
              <Checkbox
                checked={settings.allowEnrollment}
                disabled={isReadOnly}
                onChange={(e) =>
                  onChangeSettings({ ...settings, allowEnrollment: e.target.checked })
                }
                className="mt-0.5"
              />
              <div>
                <p className="text-[13.5px] font-semibold text-gray-900 dark:text-white">
                  Allow public customer enrollment
                </p>
                <p className="text-[12px] text-gray-500 dark:text-gray-400">
                  When disabled, `/api/auth/register` rejects new sign-ups while existing customers continue normally.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-xl border border-gray-200 dark:border-gray-800 p-3.5 cursor-pointer">
              <Checkbox
                checked={settings.allowCustomerPasswordReset}
                disabled={isReadOnly}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    allowCustomerPasswordReset: e.target.checked,
                  })
                }
                className="mt-0.5"
              />
              <div>
                <p className="text-[13.5px] font-semibold text-gray-900 dark:text-white">
                  Allow self-service customer password reset
                </p>
                <p className="text-[12px] text-gray-500 dark:text-gray-400">
                  When disabled, only administrators can reset customer passwords from Users Studio.
                </p>
              </div>
            </label>

            {!isReadOnly && (
              <div className="pt-1 flex justify-end">
                <Btn variant="primary" disabled={busy} onClick={() => void onSaveSettings()}>
                  <CheckCircle2 className="w-4 h-4" />
                  Save Access Settings
                </Btn>
              </div>
            )}
          </div>
        </Card>
        )}

        {canManageSettings && (
        <Card className="xl:col-span-6 p-5">
          <CardHeader
            title="Support phone number"
            subtitle="Shown to customers in the header, footer, statements and secure messages"
            action={<Phone className="w-4 h-4 text-[#0060F0]" />}
          />
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                24/7 support phone
              </span>
              <TextInput
                type="tel"
                maxLength={40}
                value={settings.supportPhone ?? ''}
                disabled={!canManageSettings || isReadOnly}
                placeholder="e.g. 1-800-935-9935"
                onChange={(e) => onChangeSettings({ ...settings, supportPhone: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                TDD / accessibility line (optional)
              </span>
              <TextInput
                type="tel"
                maxLength={40}
                value={settings.supportTdd ?? ''}
                disabled={!canManageSettings || isReadOnly}
                placeholder="e.g. 1-800-242-7383"
                onChange={(e) => onChangeSettings({ ...settings, supportTdd: e.target.value })}
              />
            </label>
            <p className="text-[12px] text-gray-500 dark:text-gray-400">
              You can change the support number for the whole system. Leave it blank to hide the number.
            </p>
            {canManageSettings && !isReadOnly && (
              <div className="pt-1 flex justify-end">
                <Btn variant="primary" disabled={busy} onClick={() => void onSaveSettings()}>
                  <CheckCircle2 className="w-4 h-4" />
                  Save Support Number
                </Btn>
              </div>
            )}
          </div>
        </Card>
        )}

        {/* System Telemetry & Session Security */}
        {canSeeTelemetry && (
        <Card className="xl:col-span-6 p-5">
          <CardHeader
            title="Environment, Runtime Telemetry & Sessions"
            subtitle="Live Node.js process health, session counts & root session revocation"
            action={
              isRoot && !isReadOnly ? (
                <Btn
                  variant="secondary"
                  size="xs"
                  disabled={busy}
                  onClick={() => void onRevokeSuperAdminSessions()}
                  title="Invalidate all other active Super Admin tokens across devices"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out Other Sessions
                </Btn>
              ) : (
                <span className="text-[11px] text-gray-500 dark:text-gray-400">
                  {isRoot ? '' : 'Root session revocation is reserved for the environment root.'}
                </span>
              )
            }
          />
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-[12.5px]">
            <div className="rounded-xl bg-gray-50 dark:bg-white/[0.04] p-3">
              <p className="text-gray-500 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-[#0060F0]" /> Runtime
              </p>
              <p className="mt-1 font-bold text-gray-900 dark:text-white">
                {system?.nodeVersion || 'Node.js'}
              </p>
              <p className="text-[11px] text-gray-400">{system?.platform || 'linux'}</p>
            </div>
            <div className="rounded-xl bg-gray-50 dark:bg-white/[0.04] p-3">
              <p className="text-gray-500 flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-[#12B76A]" /> Uptime
              </p>
              <p className="mt-1 font-bold text-gray-900 dark:text-white">
                {fmtUptime(system?.uptimeSeconds ?? 0)}
              </p>
              <p className="text-[11px] text-gray-400">Zero external rails</p>
            </div>
            <div className="rounded-xl bg-gray-50 dark:bg-white/[0.04] p-3">
              <p className="text-gray-500 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#7A5AF8]" /> Memory
              </p>
              <p className="mt-1 font-bold text-gray-900 dark:text-white">
                {system?.heapUsedMb ?? 0} MB heap
              </p>
              <p className="text-[11px] text-gray-400">RSS {system?.rssMb ?? 0} MB</p>
            </div>
            <div className="rounded-xl bg-gray-50 dark:bg-white/[0.04] p-3">
              <p className="text-gray-500 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-[#F79009]" />{' '}
                {system?.storageBackend === 'supabase-postgres' ? 'Supabase DB' : 'DB Store'}
              </p>
              <p className="mt-1 font-bold text-gray-900 dark:text-white">
                {fmtBytes(system?.dbSizeBytes ?? 0)}
              </p>
              <p className="text-[11px] text-gray-400">
                {system?.storageBackend === 'supabase-postgres'
                  ? 'Postgres 17 synced'
                  : `${system?.auditCount ?? 0} audit rows`}
              </p>
            </div>
            <div className="rounded-xl bg-gray-50 dark:bg-white/[0.04] p-3">
              <p className="text-gray-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0060F0]" /> Admin Sessions
              </p>
              <p className="mt-1 font-bold text-gray-900 dark:text-white">
                {system?.activeAdminSessions ?? 1}
              </p>
              <p className="text-[11px] text-gray-400">8h HMAC + DB verified</p>
            </div>
            <div className="rounded-xl bg-gray-50 dark:bg-white/[0.04] p-3">
              <p className="text-gray-500 flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-[#0BA5EC]" /> User Sessions
              </p>
              <p className="mt-1 font-bold text-gray-900 dark:text-white">
                {system?.activeCustomerSessions ?? 0}
              </p>
              <p className="text-[11px] text-gray-400">24h rolling TTL</p>
            </div>
          </div>
        </Card>
        )}
      </div>

      {/* Row 2: Administrator & Read-Only Auditor Accounts */}
      {canManageStaff && (
      <Card className="p-5">
        <CardHeader
          title="Administrator & Read-Only Auditor Staff Accounts"
          subtitle="Limited admins manage their assigned customers; auditors have read-only access to their assigned customers; linked staff share one login with personal banking"
          action={
            !isRootProtected && (
              <Btn variant="secondary" size="xs" onClick={() => setOwnPwdOpen(true)}>
                <KeyRound className="w-3.5 h-3.5" /> Change My Password
              </Btn>
            )
          }
        />

        {!canGrantSuperAccess && (
          <p className="mt-3 text-[11.5px] text-gray-500 dark:text-gray-400">
            Super Administrator access is granted by the environment root only. Accounts that hold it are shown
            read-only here, and this account cannot grant it to anyone.
          </p>
        )}

        {!isReadOnly && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await onCreateAdmin({
                username: staffUser.trim(),
                fullName: staffName.trim(),
                password: staffPwd,
                role: staffRole,
                createCustomerProfile: createLinkedCustomer,
                email: createLinkedCustomer ? staffEmail.trim() : undefined,
                ...(staffRole === 'admin' ? { superAdmin: staffSuperAdmin } : {}),
              });
              if (ok) {
                setStaffUser('');
                setStaffName('');
                setStaffPwd('');
                setStaffEmail('');
                setStaffSuperAdmin(false);
              }
            }}
            className="mt-4 space-y-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-white/[0.02] p-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Staff Username
                </span>
                <TextInput
                  placeholder="compliance.jane"
                  value={staffUser}
                  onChange={(e) => setStaffUser(e.target.value)}
                  minLength={4}
                  required
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Full Name
                </span>
                <TextInput
                  placeholder="Jane Doe"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  required
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Initial Password (10+ chars)
                </span>
                <TextInput
                  type="password"
                  placeholder="••••••••••"
                  value={staffPwd}
                  onChange={(e) => setStaffPwd(e.target.value)}
                  minLength={10}
                  required
                />
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-gray-600 dark:text-gray-300 mb-1">
                  Role
                </span>
                <SelectInput
                  value={staffRole}
                  onChange={(e) => {
                    const next = e.target.value as 'admin' | 'auditor';
                    setStaffRole(next);
                    if (next === 'auditor') setStaffSuperAdmin(false);
                  }}
                  className="w-full"
                >
                  <option value="admin">Limited Administrator</option>
                  <option value="auditor">Read-only Auditor</option>
                </SelectInput>
              </label>
              <Btn type="submit" variant="primary" disabled={busy}>
                <UserPlus className="w-4 h-4" /> Add Staff Account
              </Btn>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-[12px] font-medium text-gray-700 dark:text-gray-300 cursor-pointer">
                <Checkbox
                  checked={createLinkedCustomer}
                  onChange={(e) => setCreateLinkedCustomer(e.target.checked)}
                />
                Also create a linked personal banking customer profile (shared username &amp; password)
              </label>
              {createLinkedCustomer && (
                <TextInput
                  type="email"
                  placeholder="Customer email (e.g. jane@example.com)"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  required
                  className="max-w-[260px]"
                />
              )}
              {canGrantSuperAccess && staffRole === 'admin' && (
                <label className="inline-flex items-center gap-2 text-[12px] font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
                  <Checkbox
                    checked={staffSuperAdmin}
                    onChange={(e) => setStaffSuperAdmin(e.target.checked)}
                  />
                  Grant full Super Administrator access (same powers as the root super admin)
                </label>
              )}
            </div>
            {canGrantSuperAccess && staffRole === 'admin' && staffSuperAdmin && (
              <p className="text-[11px] text-amber-700 dark:text-amber-400">
                This staff account will be able to do everything the Super Administrator can do, except
                granting Super Administrator access to other staff — that stays with the environment root.
                Individual powers can be narrowed after creation with “Super Admin Access”.
              </p>
            )}
          </form>
        )}

        <div className="mt-4">
          <TableShell>
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-white/[0.02]">
                <Th>Operator</Th>
                <Th>Role</Th>
                <Th>Status</Th>
                <Th>Permissions &amp; Capabilities</Th>
                <Th>Customers / unread</Th>
                <Th>Last activity</Th>
                {!isReadOnly && <Th className="text-right">Controls</Th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800/70">
              {adminAccounts.map((adm) => {
                const isSelf = adm.username.toLowerCase() === currentAdminUsername.toLowerCase();
                const enabledCapCount = CAPABILITY_LABELS.filter(
                  (c) => (adm.capabilities?.[c.key] ?? true)
                ).length;
                const holdsSuperAccess = !!adm.superAdmin || countSuperPrivileges(adm.superPrivileges) > 0;
                const lockedForMe = holdsSuperAccess && !isRoot;
                const roleLocked = adm.protected || isReadOnly || lockedForMe;
                return (
                  <tr key={adm.id}>
                    <Td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-gray-900 dark:text-white">
                          {adm.fullName}
                        </span>
                        {isSelf && <Badge tone="primary">You</Badge>}
                        {adm.protected && <Badge tone="violet">Root Env</Badge>}
                        {adm.linkedUserId && (
                          <button
                            type="button"
                            onClick={() => onOpenLinkedCustomer(adm.linkedUserId!)}
                            className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-500/20 px-2 py-0.5 text-[10.5px] font-semibold text-[#0060F0] dark:text-blue-300 hover:underline cursor-pointer"
                            title="Inspect linked personal customer profile"
                          >
                            <Link2 className="w-3 h-3" />
                            Linked Customer
                          </button>
                        )}
                      </div>
                      <p className="text-[11.5px] text-gray-500">@{adm.username}</p>
                      {adm.supportContact && (adm.supportContact.email || adm.supportContact.phone) && (
                        <p className="text-[10.5px] text-gray-400 mt-0.5">
                          Support: {[adm.supportContact.email, adm.supportContact.phone].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </Td>
                    <Td>
                      {adm.protected || roleLocked ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge tone={adm.protected || adm.superAdmin ? 'violet' : 'info'}>
                            {adm.protected || adm.superAdmin
                              ? 'Super Admin'
                              : adm.role === 'auditor'
                                ? 'Auditor'
                                : 'Limited Admin'}
                          </Badge>
                          {adm.superAdmin && !adm.protected && (
                            <Badge tone="violet">Full access</Badge>
                          )}
                        </div>
                      ) : (
                        <SelectInput
                          value={adm.role}
                          disabled={busy}
                          onChange={(e) =>
                            void onUpdateAdmin(adm, {
                              role: e.target.value as 'admin' | 'auditor',
                            })
                          }
                          className="py-1 text-[12px]"
                        >
                          <option value="admin">Limited Admin</option>
                          <option value="auditor">Auditor</option>
                        </SelectInput>
                      )}
                    </Td>
                    <Td>
                      <Badge tone={adm.status === 'active' ? 'success' : 'error'}>
                        {adm.status}
                      </Badge>
                      {adm.status === 'disabled' && adm.lockMessage && (
                        <p className="text-xs text-gray-500 mt-1 max-w-[200px]">{adm.lockMessage}</p>
                      )}
                    </Td>
                    <Td>
                      {adm.protected || adm.superAdmin ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge tone="violet">All privileges</Badge>
                          {!adm.protected && canGrantSuperAccess && !isReadOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                setSuperStaff(adm);
                                setSuperFullDraft(true);
                                setSuperDraft({ ...DEFAULT_ADMIN_SUPER_PRIVILEGES });
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0060F0] hover:underline cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              Super Admin Access
                            </button>
                          )}
                        </div>
                      ) : adm.role === 'auditor' ? (
                        <Badge tone="info">Read-only auditor</Badge>
                      ) : (
                        <div className="space-y-1">
                          {(['createUsers', 'generateActivity', 'sendMessages'] as const).map((key) => (
                            <label className="block text-xs whitespace-nowrap" key={key}>
                              <input
                                type="checkbox"
                                className="mr-1.5"
                                disabled={busy || isReadOnly || lockedForMe}
                                checked={adm.permissions?.[key] ?? true}
                                onChange={(e) =>
                                  void onUpdateAdmin(adm, {
                                    permissions: {
                                      createUsers: adm.permissions?.createUsers ?? true,
                                      generateActivity: adm.permissions?.generateActivity ?? true,
                                      sendMessages: adm.permissions?.sendMessages ?? true,
                                      [key]: e.target.checked,
                                    },
                                  })
                                }
                              />
                              {key === 'createUsers'
                                ? 'Create customers'
                                : key === 'generateActivity'
                                  ? 'Generate activity'
                                  : 'Send messages'}
                            </label>
                          ))}
                          {!isReadOnly && !lockedForMe && (
                            <button
                              type="button"
                              onClick={() => {
                                setCapStaff(adm);
                                setCapDraft({ ...DEFAULT_ADMIN_CAPABILITIES, ...(adm.capabilities || {}) });
                              }}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0060F0] hover:underline cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              Capabilities ({enabledCapCount}/{CAPABILITY_LABELS.length})
                            </button>
                          )}
                          {canGrantSuperAccess && !isReadOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                setSuperStaff(adm);
                                setSuperFullDraft(false);
                                setSuperDraft({
                                  ...DEFAULT_ADMIN_SUPER_PRIVILEGES,
                                  ...(adm.superPrivileges || {}),
                                });
                              }}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0060F0] hover:underline cursor-pointer"
                            >
                              <ShieldCheck className="w-3 h-3" />
                              Super Admin Access ({countSuperPrivileges(adm.superPrivileges)}/
                              {SUPER_PRIVILEGE_LABELS.length})
                            </button>
                          )}
                          {lockedForMe && (
                            <p className="mt-1 text-[10.5px] text-gray-400">
                              Holds Super Administrator access — only the environment root can edit this account.
                            </p>
                          )}
                        </div>
                      )}
                    </Td>
                    <Td>
                      <div className="flex flex-col items-start gap-1">
                        <button
                          type="button"
                          onClick={() => onInspectAdminCustomers(adm.id)}
                          className="text-xs font-semibold text-[#0060F0] hover:underline cursor-pointer tabular-nums"
                          title="Filter Users directory by this administrator"
                        >
                          {adm.customerCount ?? 0} / {adm.unreadCount ?? 0}
                        </button>
                        {!adm.protected && !lockedForMe && (adm.customerCount ?? 0) > 0 && !isReadOnly && (
                          <button
                            type="button"
                            onClick={() => {
                              setReassignStaffTarget(adm);
                              setReassignReplacementId('');
                            }}
                            className="inline-flex items-center gap-1 text-[10.5px] text-gray-500 hover:text-gray-900 dark:hover:text-white cursor-pointer"
                          >
                            <Users className="w-3 h-3" /> Reassign all
                          </button>
                        )}
                      </div>
                    </Td>
                    <Td className="text-xs text-gray-500 whitespace-nowrap">
                      {adm.lastActivity ? new Date(adm.lastActivity).toLocaleString() : '—'}
                    </Td>
                    {!isReadOnly && (
                      <Td className="text-right">
                        <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                          {!lockedForMe && (
                            <Btn
                              variant="secondary"
                              size="xs"
                              disabled={busy}
                              onClick={() => {
                                setSupportStaff(adm);
                                setSupportEmail(adm.supportContact?.email || '');
                                setSupportPhone(adm.supportContact?.phone || '');
                              }}
                            >
                              Support contact
                            </Btn>
                          )}
                          {!adm.protected && !lockedForMe && (
                            <>
                              {!adm.linkedUserId && (
                                <Btn
                                  variant="secondary"
                                  size="xs"
                                  disabled={busy}
                                  onClick={() => {
                                    setLinkStaffTarget(adm);
                                    setLinkMode('create');
                                    setLinkEmail(`${adm.username}@example.com`);
                                    setLinkExistingUserId(unlinkedActiveCustomers[0]?.id || '');
                                    setLinkPasswordSource('admin');
                                  }}
                                >
                                  <Link2 className="w-3 h-3" /> Link Customer
                                </Btn>
                              )}
                              <Btn
                                variant="secondary"
                                size="xs"
                                disabled={busy || isSelf}
                                onClick={() => {
                                  if (adm.status === 'active') {
                                    setLockStaff(adm);
                                    setLockMode('disable');
                                    setLockMessage(
                                      adm.lockMessage ||
                                        'This administrator account is disabled. Contact the super administrator.'
                                    );
                                    setLockReassignChoice('keep');
                                    setLockCoverageId(adm.coverageAdminId || '');
                                  } else {
                                    void onUpdateAdmin(adm, { status: 'active', away: false });
                                  }
                                }}
                              >
                                {adm.status === 'active' ? 'Disable' : 'Enable'}
                              </Btn>
                              {adm.status === 'disabled' && (
                                <Btn
                                  variant="secondary"
                                  size="xs"
                                  disabled={busy}
                                  onClick={() => {
                                    setLockStaff(adm);
                                    setLockMode('edit');
                                    setLockMessage(
                                      adm.lockMessage ||
                                        'This administrator account is disabled. Contact the super administrator.'
                                    );
                                    setLockReassignChoice('keep');
                                  }}
                                >
                                  Edit lock message
                                </Btn>
                              )}
                              <Btn
                                variant="secondary"
                                size="xs"
                                disabled={busy || isSelf}
                                onClick={() => {
                                  setEditStaff(adm);
                                  setEditUsername(adm.username);
                                  setEditName(adm.fullName);
                                }}
                              >
                                Edit credentials
                              </Btn>
                              <Btn
                                variant="secondary"
                                size="xs"
                                disabled={busy || isSelf}
                                onClick={() => {
                                  setResetStaffTarget(adm);
                                  setResetStaffPwd('');
                                }}
                              >
                                Reset Password
                              </Btn>
                              <Btn
                                variant="danger"
                                size="xs"
                                disabled={busy || isSelf}
                                onClick={() => {
                                  setDeleteStaffTarget(adm);
                                  setDeleteReplacementId('');
                                }}
                                title={adm.linkedUserId ? 'Revoke staff access (keeps personal customer profile)' : 'Delete staff account'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Btn>
                            </>
                          )}
                        </div>
                      </Td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </TableShell>
        </div>
      </Card>
      )}

      {/* Row 3: Backup & Restore + Danger Zone Simulator Reset */}
      {canBackupRestore && (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-7 p-5">
          <CardHeader
            title="Encrypted-Hash JSON Backup & Restore"
            subtitle="Export or restore all test customers, staff accounts, accounts, ledgers & settings (`chase-simulator-backup-v1`)"
          />
          {!isRoot && (
            <p className="mt-3 text-[11.5px] text-gray-500 dark:text-gray-400">
              Staff accounts are not part of your export, and the shared password of a linked staff profile is
              withheld — only the environment root can export or restore them.
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Btn
              variant="primary"
              disabled={busy || isReadOnly}
              onClick={() => void onDownloadBackup()}
            >
              <Download className="w-4 h-4" />
              Download Full Backup (.json)
            </Btn>
            <label className="block flex-1 min-w-[200px]">
              <span className="block text-[11px] font-medium text-gray-500 mb-1">
                Select Backup JSON File
              </span>
              <input
                type="file"
                accept="application/json,.json"
                disabled={isReadOnly}
                onChange={(e) => setBackupFile(e.target.files?.[0] || null)}
                className="block w-full text-[12px] text-gray-600 dark:text-gray-300 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 dark:file:bg-white/10 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold"
              />
            </label>
            <Btn
              variant="danger"
              disabled={busy || isReadOnly || !backupFile}
              onClick={() => {
                setRestoreConfirm('');
                setRestoreAdmins(false);
                setRestoreOpen(true);
              }}
            >
              <Upload className="w-4 h-4" />
              Restore Backup
            </Btn>
          </div>
        </Card>

        <Card className="xl:col-span-5 p-5 border-red-200 dark:border-red-500/30">
          <CardHeader
            title="Reset Environment"
            subtitle="Deletes customer profiles and customer sessions while retaining audit history"
            action={<ShieldAlert className="w-4 h-4 text-[#F04438]" />}
          />
          <div className="mt-4 flex justify-end">
            <Btn
              variant="danger"
              disabled={busy || isReadOnly}
              onClick={() => setResetSimOpen(true)}
            >
              <RotateCcw className="w-4 h-4" />
              Reset Simulator…
            </Btn>
          </div>
        </Card>
      </div>
      )}

      {/* Change Own Admin Password Modal */}
      <Modal
        open={ownPwdOpen}
        onClose={() => setOwnPwdOpen(false)}
        title="Change My Administrator Password"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setOwnPwdOpen(false)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy || nextPwd.length < 10}
              onClick={async () => {
                const ok = await onChangeOwnPassword(curPwd, nextPwd);
                if (ok) {
                  setOwnPwdOpen(false);
                  setCurPwd('');
                  setNextPwd('');
                }
              }}
            >
              Update Password
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">Current Password</span>
            <TextInput
              type="password"
              value={curPwd}
              onChange={(e) => setCurPwd(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">New Password (10+ characters)</span>
            <TextInput
              type="password"
              value={nextPwd}
              onChange={(e) => setNextPwd(e.target.value)}
            />
          </label>
        </div>
      </Modal>

      {/* Granular Capabilities Modal */}
      <Modal
        open={!!capStaff}
        onClose={() => setCapStaff(null)}
        title={`Granular Capabilities — ${capStaff?.fullName || ''}`}
        footer={
          <>
            <Btn variant="secondary" onClick={() => setCapStaff(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy}
              onClick={async () => {
                if (!capStaff) return;
                const ok = await onUpdateAdmin(capStaff, { capabilities: capDraft });
                if (ok) setCapStaff(null);
              }}
            >
              Save Capabilities
            </Btn>
          </>
        }
      >
        <div className="space-y-2.5">
          <p className="text-[12.5px] text-gray-500 dark:text-gray-400">
            Control which actions <strong>@{capStaff?.username}</strong> can execute on their assigned customers.
          </p>
          {CAPABILITY_LABELS.map((item) => (
            <label
              key={item.key}
              className="flex items-start gap-2.5 rounded-xl border border-gray-200 dark:border-gray-800 p-3 cursor-pointer"
            >
              <Checkbox
                checked={capDraft[item.key]}
                onChange={(e) => setCapDraft({ ...capDraft, [item.key]: e.target.checked })}
                className="mt-0.5"
              />
              <div>
                <p className="text-[13px] font-semibold text-gray-900 dark:text-white">{item.label}</p>
                <p className="text-[11.5px] text-gray-500 dark:text-gray-400">{item.detail}</p>
              </div>
            </label>
          ))}
        </div>
      </Modal>

      {/* Super Administrator Access Modal */}
      <Modal
        open={!!superStaff}
        onClose={() => setSuperStaff(null)}
        title={`Super Administrator Access — ${superStaff?.fullName || ''}`}
        footer={
          <>
            <Btn variant="secondary" onClick={() => setSuperStaff(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy || (!superFullDraft && superStaff?.role === 'auditor')}
              onClick={async () => {
                if (!superStaff) return;
                const ok = await onUpdateAdmin(superStaff, {
                  superAdmin: superFullDraft,
                  superPrivileges: superFullDraft
                    ? { ...DEFAULT_ADMIN_SUPER_PRIVILEGES }
                    : { ...superDraft },
                });
                if (ok) setSuperStaff(null);
              }}
            >
              Save Super Admin Access
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[12.5px] text-gray-500 dark:text-gray-400">
            Choose how much of the Super Administrator’s power <strong>@{superStaff?.username}</strong> receives.
            Every selection is enforced by the server and recorded in the audit trail. A real change applies
            immediately: the staff member is signed out of the console and picks up the new access on their next
            sign-in.
          </p>
          {superStaff?.role === 'auditor' && (
            <p className="text-[12px] text-amber-700 dark:text-amber-400">
              Auditors are read-only and cannot hold Super Administrator access. Switch the role to Limited Admin first.
            </p>
          )}
          <label className="flex items-start gap-2.5 rounded-xl border border-violet-200 dark:border-violet-500/30 bg-violet-50/50 dark:bg-violet-500/10 p-3 cursor-pointer">
            <Checkbox
              checked={superFullDraft}
              disabled={superStaff?.role === 'auditor'}
              onChange={(e) => setSuperFullDraft(e.target.checked)}
              className="mt-0.5"
            />
            <div>
              <p className="text-[13px] font-semibold text-gray-900 dark:text-white">
                Full Super Administrator access
              </p>
              <p className="text-[11.5px] text-gray-500 dark:text-gray-400">
                Everything the Super Administrator can do: all customers, all staff, settings, backups, batch engines,
                unlimited/overdraft amounts and the full audit trail. Granting Super Administrator access to other
                staff stays with the environment root.
              </p>
            </div>
          </label>
          {!superFullDraft && (
            <div className="space-y-2">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-gray-400">
                Or pick individual Super Administrator powers
              </p>
              {SUPER_PRIVILEGE_LABELS.map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-2.5 rounded-xl border border-gray-200 dark:border-gray-800 p-3 cursor-pointer"
                >
                  <Checkbox
                    checked={!!superDraft[item.key]}
                    onChange={(e) => setSuperDraft({ ...superDraft, [item.key]: e.target.checked })}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="text-[13px] font-semibold text-gray-900 dark:text-white">{item.label}</p>
                    <p className="text-[11.5px] text-gray-500 dark:text-gray-400">{item.detail}</p>
                  </div>
                </label>
              ))}
            </div>
          )}
          {superStaff && !superStaff.protected && superStaff.role === 'admin' && !superFullDraft && (
            <p className="text-[11.5px] text-gray-400">
              Selected powers: {countSuperPrivileges(superDraft)}/{SUPER_PRIVILEGE_LABELS.length}. These stack on top of the
              account’s regular permissions and capabilities.
            </p>
          )}
        </div>
      </Modal>

      {/* Support Contact Modal */}
      <Modal
        open={!!supportStaff}
        onClose={() => setSupportStaff(null)}
        title={
          supportStaff?.protected
            ? 'Super Administrator Default Support Contact'
            : `Customer Support Contact — ${supportStaff?.fullName || ''}`
        }
        footer={
          <>
            <Btn variant="secondary" onClick={() => setSupportStaff(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy}
              onClick={async () => {
                if (
                  supportStaff &&
                  (await onUpdateAdmin(supportStaff, {
                    supportContact: { email: supportEmail.trim(), phone: supportPhone.trim() },
                  }))
                ) {
                  setSupportStaff(null);
                }
              }}
            >
              Save contact
            </Btn>
          </>
        }
      >
        <p className="text-sm mb-3 text-gray-600 dark:text-gray-300">
          {supportStaff?.protected
            ? 'Displayed to customers assigned to Super admin (or whose assigned admin is disabled). This does not configure email or phone delivery.'
            : 'Displayed to this administrator’s assigned customers. This does not configure email or phone delivery.'}
        </p>
        <label className="block mb-3">
          <span className="block text-xs font-medium mb-1">Support email</span>
          <TextInput type="email" maxLength={254} value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} />
        </label>
        <label className="block">
          <span className="block text-xs font-medium mb-1">Support phone</span>
          <TextInput type="tel" maxLength={40} value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} />
        </label>
      </Modal>

      {/* Edit Credentials Modal */}
      <Modal
        open={!!editStaff}
        onClose={() => setEditStaff(null)}
        title="Edit Administrator Credentials"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setEditStaff(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy}
              onClick={async () => {
                if (
                  editStaff &&
                  (await onUpdateAdmin(editStaff, {
                    ...(editStaff.linkedUserId ? {} : { username: editUsername.trim() }),
                    fullName: editName.trim(),
                  }))
                ) {
                  setEditStaff(null);
                }
              }}
            >
              Save
            </Btn>
          </>
        }
      >
        <p className="text-sm mb-3 text-gray-600 dark:text-gray-300">
          Passwords cannot be viewed. Use Reset Password to set a new one.
        </p>
        <label className="block mb-3">
          <span className="block text-xs font-medium mb-1">
            Username {editStaff?.linkedUserId ? '(locked — linked to customer profile)' : ''}
          </span>
          <TextInput
            value={editUsername}
            disabled={!!editStaff?.linkedUserId}
            onChange={(e) => setEditUsername(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="block text-xs font-medium mb-1">Full name</span>
          <TextInput value={editName} onChange={(e) => setEditName(e.target.value)} />
        </label>
      </Modal>

      {/* Disable / Edit Lock Message Modal */}
      <Modal
        open={!!lockStaff}
        onClose={() => setLockStaff(null)}
        title={lockMode === 'edit' ? 'Edit Lock Message' : `Disable Administrator — ${lockStaff?.fullName || ''}`}
        footer={
          <>
            <Btn variant="secondary" onClick={() => setLockStaff(null)}>
              Cancel
            </Btn>
            <Btn
              variant={lockMode === 'edit' ? 'primary' : 'danger'}
              disabled={busy || !lockMessage.trim()}
              onClick={async () => {
                if (!lockStaff) return;
                const patch: Parameters<SettingsProps['onUpdateAdmin']>[1] = {
                  status: 'disabled',
                  lockMessage: lockMessage.trim(),
                };
                if (lockMode === 'disable' && lockReassignChoice !== 'keep') {
                  patch.replacementAdminId = lockReassignChoice === '__root__' ? null : lockReassignChoice;
                }
                if (lockMode === 'disable' && lockReassignChoice === 'keep' && lockCoverageId) {
                  patch.coverageAdminId = lockCoverageId;
                }
                if (await onUpdateAdmin(lockStaff, patch)) setLockStaff(null);
              }}
            >
              {lockMode === 'edit' ? 'Save lock message' : 'Disable administrator'}
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            This message is shown when the administrator enters the correct password. Existing admin sessions will be invalidated.
            {lockStaff?.linkedUserId && ' Their linked personal customer account remains accessible.'}
          </p>
          <label className="block">
            <span className="block text-xs font-medium mb-1">Sign-in error message</span>
            <TextInput maxLength={300} value={lockMessage} onChange={(e) => setLockMessage(e.target.value)} />
          </label>
          {lockMode === 'disable' && (lockStaff?.customerCount || 0) > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-500/10 dark:border-amber-500/30 p-3 space-y-2">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                {lockStaff?.fullName} currently owns {lockStaff?.customerCount} customer
                {lockStaff?.customerCount === 1 ? '' : 's'}.
              </p>
              <label className="block">
                <span className="block text-[11.5px] font-medium mb-1">Assigned customer handoff</span>
                <SelectInput
                  value={lockReassignChoice}
                  onChange={(e) => setLockReassignChoice(e.target.value)}
                  className="w-full"
                >
                  <option value="keep">Keep assigned to this administrator (manageable by Super admin)</option>
                  <option value="__root__">Reassign all to Super administrator</option>
                  {replacementChoicesFor(lockStaff?.id).map((a) => (
                    <option key={a.id} value={a.id}>
                      Reassign all to {a.fullName} (@{a.username})
                    </option>
                  ))}
                </SelectInput>
              </label>
              {lockReassignChoice === 'keep' && (
                <label className="block">
                  <span className="block text-[11.5px] font-medium mb-1">Cover their chats while disabled</span>
                  <SelectInput value={lockCoverageId} onChange={(e) => setLockCoverageId(e.target.value)} className="w-full">
                    <option value="">No coverage (Super admin only)</option>
                    {replacementChoicesFor(lockStaff?.id).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.fullName} (@{a.username}) covers this desk
                      </option>
                    ))}
                  </SelectInput>
                </label>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Guided Bulk Reassign Customers Modal */}
      <Modal
        open={!!reassignStaffTarget}
        onClose={() => setReassignStaffTarget(null)}
        title={`Reassign Customers — ${reassignStaffTarget?.fullName || ''}`}
        footer={
          <>
            <Btn variant="secondary" onClick={() => setReassignStaffTarget(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy}
              onClick={async () => {
                if (!reassignStaffTarget) return;
                const ok = await onReassignCustomers(
                  reassignStaffTarget,
                  reassignReplacementId || null
                );
                if (ok) setReassignStaffTarget(null);
              }}
            >
              Reassign All ({reassignStaffTarget?.customerCount || 0})
            </Btn>
          </>
        }
      >
        <div className="space-y-3 text-sm text-gray-600 dark:text-gray-300">
          <p>
            Move all <strong>{reassignStaffTarget?.customerCount || 0}</strong> customers owned by{' '}
            <strong>@{reassignStaffTarget?.username}</strong> to another owner. All customer balances, messages, and staff notes are preserved.
          </p>
          <label className="block">
            <span className="block text-xs font-medium mb-1">New Owner</span>
            <SelectInput
              value={reassignReplacementId}
              onChange={(e) => setReassignReplacementId(e.target.value)}
              className="w-full"
            >
              <option value="">Super administrator</option>
              {replacementChoicesFor(reassignStaffTarget?.id).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName} (@{a.username})
                </option>
              ))}
            </SelectInput>
          </label>
        </div>
      </Modal>

      {/* Confirm Delete / Revoke Staff Modal (with Atomic Reassignment) */}
      <Modal
        open={!!deleteStaffTarget}
        onClose={() => setDeleteStaffTarget(null)}
        title={
          deleteStaffTarget?.linkedUserId
            ? `Revoke Staff Access — ${deleteStaffTarget.fullName}`
            : `Delete Staff Account — ${deleteStaffTarget?.fullName || ''}`
        }
        footer={
          <>
            <Btn variant="secondary" onClick={() => setDeleteStaffTarget(null)}>
              Cancel
            </Btn>
            <Btn
              variant="danger"
              disabled={busy}
              onClick={async () => {
                if (!deleteStaffTarget) return;
                const needsReassign = (deleteStaffTarget.customerCount || 0) > 0;
                const ok = await onDeleteAdmin(
                  deleteStaffTarget,
                  needsReassign ? (deleteReplacementId || null) : undefined
                );
                if (ok) setDeleteStaffTarget(null);
              }}
            >
              {deleteStaffTarget?.linkedUserId ? 'Revoke Staff Access' : 'Delete Staff Account'}
            </Btn>
          </>
        }
      >
        <div className="space-y-3 text-sm text-gray-600 dark:text-gray-300">
          <p>
            {deleteStaffTarget?.linkedUserId ? (
              <>
                Remove administrator privileges from <strong>@{deleteStaffTarget.username}</strong> and sign out all admin sessions. Their personal banking customer profile and balances will remain intact.
              </>
            ) : (
              <>
                Permanently remove staff account <strong>@{deleteStaffTarget?.username}</strong> and invalidate all active sessions?
              </>
            )}
          </p>
          {(deleteStaffTarget?.customerCount || 0) > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-500/10 dark:border-amber-500/30 p-3 space-y-2">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                This administrator owns {deleteStaffTarget?.customerCount} customer
                {deleteStaffTarget?.customerCount === 1 ? '' : 's'}. They will be reassigned atomically before removal:
              </p>
              <label className="block">
                <span className="block text-[11.5px] font-medium mb-1">Reassign customers to</span>
                <SelectInput
                  value={deleteReplacementId}
                  onChange={(e) => setDeleteReplacementId(e.target.value)}
                  className="w-full"
                >
                  <option value="">Super administrator</option>
                  {replacementChoicesFor(deleteStaffTarget?.id).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fullName} (@{a.username})
                    </option>
                  ))}
                </SelectInput>
              </label>
            </div>
          )}
        </div>
      </Modal>

      {/* Link Existing Staff Account to Customer Profile Modal */}
      <Modal
        open={!!linkStaffTarget}
        onClose={() => setLinkStaffTarget(null)}
        title={`Link Customer Profile — ${linkStaffTarget?.fullName || ''}`}
        footer={
          <>
            <Btn variant="secondary" onClick={() => setLinkStaffTarget(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={
                busy ||
                (linkMode === 'create' ? !linkEmail.trim() : !linkExistingUserId)
              }
              onClick={async () => {
                if (!linkStaffTarget) return;
                const ok =
                  linkMode === 'create'
                    ? await onLinkCustomer(linkStaffTarget, { mode: 'create', email: linkEmail.trim() })
                    : await onLinkCustomer(linkStaffTarget, {
                        mode: 'existing',
                        userId: linkExistingUserId,
                        passwordSource: linkPasswordSource,
                      });
                if (ok) setLinkStaffTarget(null);
              }}
            >
              Link Customer Profile
            </Btn>
          </>
        }
      >
        <div className="space-y-3.5 text-sm text-gray-600 dark:text-gray-300">
          <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 p-0.5 bg-gray-50 dark:bg-white/5">
            <button
              type="button"
              onClick={() => setLinkMode('create')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                linkMode === 'create' ? 'bg-white dark:bg-[#0060F0] text-[#0060F0] dark:text-white shadow-xs' : 'text-gray-500'
              }`}
            >
              Create New Customer
            </button>
            <button
              type="button"
              onClick={() => setLinkMode('existing')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                linkMode === 'existing' ? 'bg-white dark:bg-[#0060F0] text-[#0060F0] dark:text-white shadow-xs' : 'text-gray-500'
              }`}
            >
              Link Existing Customer
            </button>
          </div>

          {linkMode === 'create' ? (
            <>
              <p className="text-xs">
                Creates a matching personal customer profile with username <strong>@{linkStaffTarget?.username}</strong> and the staff member&apos;s current password.
              </p>
              <label className="block">
                <span className="block text-xs font-medium mb-1">Customer Email Address</span>
                <TextInput
                  type="email"
                  value={linkEmail}
                  onChange={(e) => setLinkEmail(e.target.value)}
                  placeholder="staff@example.com"
                />
              </label>
            </>
          ) : (
            <>
              <p className="text-xs">
                Links <strong>@{linkStaffTarget?.username}</strong> to an existing active customer. The admin username will be aligned to the selected customer&apos;s username and existing sessions will be signed out.
              </p>
              {unlinkedActiveCustomers.length === 0 ? (
                <p className="text-xs text-amber-700">No unlinked active customer profiles are available.</p>
              ) : (
                <>
                  <label className="block">
                    <span className="block text-xs font-medium mb-1">Select Existing Customer</span>
                    <SelectInput
                      value={linkExistingUserId}
                      onChange={(e) => setLinkExistingUserId(e.target.value)}
                      className="w-full"
                    >
                      {unlinkedActiveCustomers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName} (@{u.username} · {u.email})
                        </option>
                      ))}
                    </SelectInput>
                  </label>
                  <label className="block">
                    <span className="block text-xs font-medium mb-1">Shared Password Source</span>
                    <SelectInput
                      value={linkPasswordSource}
                      onChange={(e) => setLinkPasswordSource(e.target.value as 'admin' | 'customer')}
                      className="w-full"
                    >
                      <option value="admin">Use staff member&apos;s current admin password</option>
                      <option value="customer">Use selected customer&apos;s current password</option>
                    </SelectInput>
                  </label>
                </>
              )}
            </>
          )}
        </div>
      </Modal>

      {/* Reset Staff Password Modal */}
      <Modal
        open={!!resetStaffTarget}
        onClose={() => setResetStaffTarget(null)}
        title={`Reset Password — @${resetStaffTarget?.username}`}
        footer={
          <>
            <Btn variant="secondary" onClick={() => setResetStaffTarget(null)}>
              Cancel
            </Btn>
            <Btn
              variant="primary"
              disabled={busy || resetStaffPwd.length < 10}
              onClick={async () => {
                if (!resetStaffTarget) return;
                const ok = await onUpdateAdmin(resetStaffTarget, { password: resetStaffPwd });
                if (ok) {
                  setResetStaffTarget(null);
                  setResetStaffPwd('');
                }
              }}
            >
              Reset Staff Password
            </Btn>
          </>
        }
      >
        <div className="space-y-2.5">
          {resetStaffTarget?.linkedUserId && (
            <p className="text-xs text-blue-700 dark:text-blue-300">
              This staff account is linked to a personal customer profile. Resetting updates both and signs out all sessions.
            </p>
          )}
          <label className="block">
            <span className="block text-[12px] font-medium mb-1">
              New Password (minimum 10 characters)
            </span>
            <TextInput
              type="password"
              value={resetStaffPwd}
              onChange={(e) => setResetStaffPwd(e.target.value)}
            />
          </label>
        </div>
      </Modal>

      {/* Restore Backup Modal */}
      <Modal
        open={restoreOpen}
        onClose={() => {
          setRestoreOpen(false);
          setRestoreConfirm('');
        }}
        title="Restore Backup"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setRestoreOpen(false)}>
              Cancel
            </Btn>
            <Btn
              variant="danger"
              disabled={busy || restoreConfirm !== 'RESTORE SIMULATOR BACKUP' || !backupFile}
              onClick={async () => {
                if (!backupFile) return;
                const ok = await onRestoreBackup(backupFile, restoreConfirm, restoreAdmins);
                if (ok) {
                  setBackupFile(null);
                  setRestoreConfirm('');
                  setRestoreAdmins(false);
                  setRestoreOpen(false);
                }
              }}
            >
              Confirm Restore
            </Btn>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] text-gray-600 dark:text-gray-300">
            Restoring replaces all test customer records and revokes active customer sessions. Type{' '}
            <code className="font-mono font-bold text-[#F04438]">RESTORE SIMULATOR BACKUP</code>:
          </p>
          {isRoot ? (
            <label className="flex items-start gap-2.5 rounded-xl border border-gray-200 dark:border-gray-800 p-3 cursor-pointer text-[12.5px]">
              <Checkbox
                checked={restoreAdmins}
                onChange={(e) => setRestoreAdmins(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Also restore staff administrator accounts</strong> (if included in this backup file). Required when restoring a snapshot containing linked staff accounts. The backup must have been exported by the environment root — a customers-only export carries no staff records.
              </span>
            </label>
          ) : (
            <p className="text-[12px] text-gray-500 dark:text-gray-400">
              Staff administrator accounts are never restored from a backup by this account — only the environment
              root Super Administrator can do that. Customer records, accounts, ledgers and settings will be restored.
            </p>
          )}
          <TextInput
            value={restoreConfirm}
            onChange={(e) => setRestoreConfirm(e.target.value)}
            placeholder="RESTORE SIMULATOR BACKUP"
          />
        </div>
      </Modal>

      {/* Reset Simulator Modal */}
      <Modal
        open={resetSimOpen}
        onClose={() => {
          setResetSimOpen(false);
          setResetSimConfirm('');
        }}
        title="Confirm Full Reset"
        footer={
          <>
            <Btn variant="secondary" onClick={() => setResetSimOpen(false)}>
              Cancel
            </Btn>
            <Btn
              variant="danger"
              disabled={busy || resetSimConfirm !== 'RESET SIMULATOR'}
              onClick={async () => {
                const ok = await onResetSimulator(resetSimConfirm);
                if (ok) {
                  setResetSimConfirm('');
                  setResetSimOpen(false);
                }
              }}
            >
              Reset Simulator
            </Btn>
          </>
        }
      >
        <p className="text-[13px] text-gray-600 dark:text-gray-300">
          Deletes all customer profiles and their sessions. No sample customer will be restored. Type{' '}
          <code className="font-mono font-bold text-[#F04438]">RESET SIMULATOR</code>:
        </p>
        <TextInput
          className="mt-3"
          value={resetSimConfirm}
          onChange={(e) => setResetSimConfirm(e.target.value)}
          placeholder="RESET SIMULATOR"
        />
      </Modal>
    </div>
  );
};
