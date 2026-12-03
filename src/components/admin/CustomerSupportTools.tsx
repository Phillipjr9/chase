import React, { useEffect, useState } from 'react';
import { adminFetch, type AdminAccountRow } from './types';
import { Btn, SelectInput, TextInput } from './ui';

interface Note { id: string; text: string; author: string; createdAt: string }
interface Props {
  userId: string;
  token: string;
  canAssignOwners: boolean;
  admins: AdminAccountRow[];
  ownerId?: string | null;
  status?: string;
  onRefresh: () => Promise<unknown>;
  readOnly: boolean;
}

export const CustomerSupportTools: React.FC<Props> = ({
  userId,
  token,
  canAssignOwners,
  admins,
  ownerId,
  status,
  onRefresh,
  readOnly,
}) => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const base = `/api/admin/users/${encodeURIComponent(userId)}`;
  const linkedAdmin = admins.find((a) => a.linkedUserId === userId);
  const assignableAdmins = admins.filter(
    (a) => !a.protected && a.status === 'active' && (a.role === 'admin' || a.role === 'auditor')
  );
  const currentDisabledOwner = ownerId ? admins.find((a) => a.id === ownerId && a.status !== 'active') : null;

  useEffect(() => {
    let active = true;
    setNotes([]);
    setError('');
    setText('');
    adminFetch<{ notes: Note[] }>(`${base}/staff-notes`, {}, token)
      .then((r) => {
        if (active) setNotes(r.notes);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base, token]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Conversation status</h3>
        <SelectInput
          aria-label="Conversation status"
          value={status || 'open'}
          disabled={busy || readOnly}
          onChange={(e) => {
            const value = e.target.value;
            void run(async () => {
              await adminFetch(`${base}/support-status`, { method: 'PUT', body: JSON.stringify({ status: value }) }, token);
              await onRefresh();
            });
          }}
        >
          <option value="open">Open</option>
          <option value="pending">Pending</option>
          <option value="resolved">Resolved</option>
        </SelectInput>
      </section>

      {canAssignOwners && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Assigned staff</h3>
          {linkedAdmin ? (
            <p className="text-xs text-gray-600 dark:text-gray-300">
              Linked administrator account ({linkedAdmin.role === 'auditor' ? 'Auditor' : 'Admin'}). Managed exclusively by Super admin.
            </p>
          ) : (
            <SelectInput
              aria-label="Assigned staff owner"
              value={ownerId || ''}
              disabled={busy || readOnly}
              onChange={(e) => {
                const value = e.target.value;
                void run(async () => {
                  await adminFetch(`${base}/assign-admin`, { method: 'PUT', body: JSON.stringify({ adminId: value || null }) }, token);
                  await onRefresh();
                });
              }}
            >
              <option value="">Super admin only</option>
              {currentDisabledOwner && (
                <option value={currentDisabledOwner.id}>
                  {currentDisabledOwner.fullName} ({currentDisabledOwner.username} — disabled)
                </option>
              )}
              {assignableAdmins.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName} ({a.username}){a.role === 'auditor' ? ' — Auditor (read-only)' : ''}
                </option>
              ))}
            </SelectInput>
          )}
        </section>
      )}

      <section className="space-y-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Private notes</h3>
        <p className="text-[11px] text-gray-500">Visible to authorized administrators, never to the customer.</p>
        {notes.length === 0 && <p className="text-xs text-gray-500">No notes yet.</p>}
        <div className="max-h-48 space-y-2 overflow-auto">
          {notes.map((n) => (
            <div key={n.id} className="rounded-lg border border-gray-200 p-2 text-xs dark:border-gray-700">
              <b>{n.author}</b> · {new Date(n.createdAt).toLocaleString()}
              <p className="mt-1 whitespace-pre-wrap">{n.text}</p>
            </div>
          ))}
        </div>
        {!readOnly && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const r = await adminFetch<{ notes: Note[] }>(`${base}/staff-notes`, { method: 'POST', body: JSON.stringify({ text }) }, token);
                setNotes(r.notes);
                setText('');
              });
            }}
          >
            <TextInput aria-label="Private note" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Add a private note" />
            <Btn type="submit" disabled={!text.trim() || busy} size="sm">
              Add note
            </Btn>
          </form>
        )}
      </section>

      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
};
