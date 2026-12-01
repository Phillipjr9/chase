import React, { useMemo, useState } from 'react';
import { AlertCircle, ArrowRightLeft, CheckCircle2, Landmark } from 'lucide-react';
import { Account, User, fmtMoney, repayPlanLoan, rolloverRetirement, takePlanLoan } from '../banking/store';

const INK = '#131313';
const MUTED = '#5C5C5C';
const LINE = '#E4E6E8';
const BLUE = '#1A4488';

interface Props {
  user: User;
  account: Account;
  onUpdateUser: (user: User) => void;
}

const fieldStyle: React.CSSProperties = { borderColor: '#B7BEC6' };

/** Real 401(k) plan actions: loans against the balance and rollovers between plans. */
export const RetirementPlanActions: React.FC<Props> = ({ user, account, onUpdateUser }) => {
  const depositAccounts = useMemo(
    () => user.accounts.filter((a) => a.type === 'checking' || a.type === 'savings'),
    [user.accounts]
  );
  const otherPlans = useMemo(
    () => user.accounts.filter((a) => a.type === '401k' && a.id !== account.id),
    [user.accounts, account.id]
  );

  const [amount, setAmount] = useState('');
  const [term, setTerm] = useState('36');
  const [destinationId, setDestinationId] = useState(depositAccounts[0]?.id || '');
  const [repaySourceId, setRepaySourceId] = useState(depositAccounts[0]?.id || '');
  const [rolloverAmount, setRolloverAmount] = useState('');
  const [rolloverFromId, setRolloverFromId] = useState(otherPlans[0]?.id || '');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const activeLoans = (account.loans || []).filter((loan) => loan.status === 'active');
  const maxLoan = Math.min(50000, Math.max(0, account.balance) * 0.5);

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setNotice(null);
    try {
      await action();
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'That did not work.' });
    } finally {
      setBusy(null);
    }
  };

  const submitLoan = () =>
    run('loan', async () => {
      const value = Number(amount);
      if (!Number.isFinite(value) || value < 500) throw new Error('Enter a loan amount of at least $500.');
      if (!destinationId) throw new Error('Choose a checking or savings account to receive the loan.');
      const updated = await takePlanLoan(account.id, destinationId, value, Number(term));
      onUpdateUser(updated);
      const destination = updated.accounts.find((a) => a.id === destinationId);
      setNotice({
        kind: 'success',
        text: `${fmtMoney(value)} moved from ${account.name} to ${destination?.name || 'your account'}.`,
      });
      setAmount('');
    });

  const submitRepayment = (loanId: string, monthlyPayment: number) =>
    run(`repay-${loanId}`, async () => {
      if (!repaySourceId) throw new Error('Choose a checking or savings account to repay from.');
      const updated = await repayPlanLoan(account.id, loanId, repaySourceId, monthlyPayment);
      onUpdateUser(updated);
      setNotice({ kind: 'success', text: `Plan loan payment of ${fmtMoney(monthlyPayment)} posted.` });
    });

  const submitRollover = () =>
    run('rollover', async () => {
      const value = Number(rolloverAmount);
      if (!Number.isFinite(value) || value <= 0) throw new Error('Enter a rollover amount.');
      if (!rolloverFromId) throw new Error('Choose the plan to roll money from.');
      const updated = await rolloverRetirement(rolloverFromId, account.id, value);
      onUpdateUser(updated);
      setNotice({ kind: 'success', text: `${fmtMoney(value)} rolled into ${account.name}.` });
      setRolloverAmount('');
    });

  return (
    <section className="mt-5 rounded-[6px] border bg-white p-4" style={{ borderColor: LINE }}>
      <div className="flex items-center gap-2">
        <Landmark className="w-4 h-4" style={{ color: BLUE }} />
        <h3 className="text-[14px] font-semibold" style={{ color: INK }}>
          Plan loans &amp; rollovers
        </h3>
      </div>
      <p className="mt-1 text-[12px]" style={{ color: MUTED }}>
        Borrow up to 50% of your vested balance (maximum $50,000) or consolidate another Chase plan
        into this one.
      </p>

      {notice && (
        <p
          role="status"
          className={`mt-2 flex items-center gap-1.5 text-[12.5px] ${
            notice.kind === 'error' ? 'text-[#B42318]' : 'text-[#138842]'
          }`}
        >
          {notice.kind === 'error' ? <AlertCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
          {notice.text}
        </p>
      )}

      {activeLoans.length > 0 && (
        <div className="mt-3 rounded-[4px] border p-3" style={{ borderColor: LINE }}>
          <p className="text-[11.5px] font-semibold uppercase tracking-wider" style={{ color: MUTED }}>
            Outstanding loans
          </p>
          <ul className="mt-2 space-y-2">
            {activeLoans.map((loan) => (
              <li key={loan.id} className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                <span style={{ color: INK }}>
                  {fmtMoney(loan.outstanding)} of {fmtMoney(loan.amount)} · {loan.termMonths} months ·{' '}
                  {loan.apr}% APR
                </span>
                <button
                  type="button"
                  disabled={busy !== null || depositAccounts.length === 0}
                  onClick={() => submitRepayment(loan.id, loan.monthlyPayment)}
                  className="px-3 py-1.5 rounded-[4px] text-[12px] font-semibold text-white cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: BLUE }}
                >
                  {busy === `repay-${loan.id}` ? 'Posting…' : `Pay ${fmtMoney(loan.monthlyPayment)}`}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {depositAccounts.length === 0 ? (
        <p className="mt-3 text-[12.5px]" style={{ color: MUTED }}>
          Open a checking or savings account to take a plan loan.
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
          <label className="block">
            <span className="block text-[11.5px] font-semibold" style={{ color: MUTED }}>Loan amount</span>
            <input
              type="number"
              min={500}
              step="50"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Up to ${fmtMoney(maxLoan)}`}
              className="mt-1 h-9 w-full px-2 border rounded-[4px] text-[13px]"
              style={fieldStyle}
            />
          </label>
          <label className="block">
            <span className="block text-[11.5px] font-semibold" style={{ color: MUTED }}>Term</span>
            <select
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="mt-1 h-9 w-full px-2 border rounded-[4px] text-[13px]"
              style={fieldStyle}
            >
              {['12', '24', '36', '60'].map((months) => (
                <option key={months} value={months}>
                  {months} months
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-[11.5px] font-semibold" style={{ color: MUTED }}>Deposit to</span>
            <select
              value={destinationId}
              onChange={(e) => setDestinationId(e.target.value)}
              className="mt-1 h-9 w-full px-2 border rounded-[4px] text-[13px]"
              style={fieldStyle}
            >
              {depositAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nickname?.trim() || a.name} (…{a.mask})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy !== null || maxLoan < 500}
            onClick={submitLoan}
            className="h-9 px-4 rounded-[4px] text-[13px] font-semibold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: BLUE }}
          >
            {busy === 'loan' ? 'Processing…' : 'Take plan loan'}
          </button>
        </div>
      )}

      {activeLoans.length > 0 && depositAccounts.length > 0 && (
        <label className="mt-2 block max-w-[260px]">
          <span className="block text-[11.5px] font-semibold" style={{ color: MUTED }}>Repay loans from</span>
          <select
            value={repaySourceId}
            onChange={(e) => setRepaySourceId(e.target.value)}
            className="mt-1 h-9 w-full px-2 border rounded-[4px] text-[13px]"
            style={fieldStyle}
          >
            {depositAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nickname?.trim() || a.name} (…{a.mask}) · {fmtMoney(a.balance)}
              </option>
            ))}
          </select>
        </label>
      )}

      {otherPlans.length > 0 && (
        <div className="mt-4 border-t pt-3" style={ { borderColor: LINE } }>
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold" style={{ color: INK }}>
            <ArrowRightLeft className="w-3.5 h-3.5" style={{ color: BLUE }} /> Roll over another plan
          </p>
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
            <label className="block">
              <span className="block text-[11.5px] font-semibold" style={{ color: MUTED }}>From plan</span>
              <select
                value={rolloverFromId}
                onChange={(e) => setRolloverFromId(e.target.value)}
                className="mt-1 h-9 w-full px-2 border rounded-[4px] text-[13px]"
                style={fieldStyle}
              >
                {otherPlans.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nickname?.trim() || a.name} · {fmtMoney(a.balance)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-[11.5px] font-semibold" style={{ color: MUTED }}>Amount</span>
              <input
                type="number"
                min={1}
                step="0.01"
                value={rolloverAmount}
                onChange={(e) => setRolloverAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1 h-9 w-full px-2 border rounded-[4px] text-[13px]"
                style={fieldStyle}
              />
            </label>
            <button
              type="button"
              disabled={busy !== null}
              onClick={submitRollover}
              className="h-9 px-4 rounded-[4px] text-[13px] font-semibold text-white cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: BLUE }}
            >
              {busy === 'rollover' ? 'Rolling over…' : 'Roll over'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
