/* -------------------------------------------------------------------------- */
/* Admin Console — 1-on-1 customer messenger (WhatsApp-style)                  */
/* -------------------------------------------------------------------------- */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  CheckCheck,
  ChevronDown,
  Mail,
  MessageCircle,
  PanelRight,
  Phone,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AccountNotice, SecureMessage, SecureMessageCategory, User } from '../../banking/store';
import { DesktopAlertsBanner } from '../DesktopAlertsBanner';
import { CustomerSupportTools } from './CustomerSupportTools';
import { adminFetch, type AdminAccountRow, type AdminUserRow } from './types';
import {
  Badge,
  Btn,
  Card,
  CardHeader,
  EmptyState,
  SelectInput,
  TextInput,
  relTime,
} from './ui';

export interface AdminMessageThread {
  userId: string;
  username: string;
  fullName: string;
  email: string;
  status: string;
  unreadForAdmin: number;
  supportStatus?: string;
  accountNotice: AccountNotice | null;
  lastMessageAt: string;
  messages: SecureMessage[];
  ownerAdminId?: string | null;
  ownerName?: string;
  covering?: boolean;
  ownProfile?: boolean;
  linkedAdminId?: string | null;
  linkedAdminName?: string | null;
}

interface MessagesSupportTabProps {
  users: AdminUserRow[];
  token: string;
  selectedUser: User | null;
  threads: AdminMessageThread[];
  readOnly: boolean;
  canSendMessages: boolean;
  isSuperAdmin?: boolean;
  canAssignOwners?: boolean;
  canEditSupportContact?: boolean;
  ownSupportContact?: { email: string; phone: string };
  ownAway?: boolean;
  ownCoverageAdminId?: string | null;
  coverageOptions?: { id: string; fullName: string; username: string }[];
  admins?: AdminAccountRow[];
  ownLinkedUserId?: string | null;
  onRefresh?: () => Promise<unknown>;
  onSaveSupportContact?: (email: string, phone: string) => Promise<boolean>;
  onSaveCoverage?: (away: boolean, coverageAdminId: string | null) => Promise<boolean>;
  onSelectUser: (userId: string) => void;
  onSendAdvisorMessage: (
    userId: string,
    payload: { subject: string; category: SecureMessageCategory; body: string }
  ) => Promise<void>;
  onMarkThreadRead: (userId: string) => Promise<void>;
  onUpdateAccountNotice: (
    userId: string,
    notice: {
      tone: 'info' | 'warning' | 'urgent' | 'success';
      title: string;
      message: string;
      dismissible: boolean;
    } | null
  ) => Promise<void>;
}

const BANNER_PRESETS = [
  {
    label: 'Wire Verification Hold',
    tone: 'warning' as const,
    title: 'Wire Compliance Verification Required',
    message:
      'Your outbound domestic wire requires brief callback verification with Chase Wire Operations before release.',
    dismissible: false,
  },
  {
    label: 'Private Client Welcome',
    tone: 'info' as const,
    title: 'Chase Private Client Relationship Active',
    message:
      'Complimentary domestic wires, preferred deposit yields, and dedicated J.P. Morgan advisor access are now active on your profile.',
    dismissible: true,
  },
  {
    label: 'Provisional Dispute Credit',
    tone: 'success' as const,
    title: 'Provisional Dispute Credit Posted',
    message:
      'We have applied a temporary credit to your Chase card while our merchant claims team completes its investigation.',
    dismissible: true,
  },
  {
    label: 'Security Review Notice',
    tone: 'urgent' as const,
    title: 'Action Needed: Verify Recent Sign-In Activity',
    message:
      'Please review your recent account activity and confirm via Secure Messages to keep uninterrupted card & transfer access.',
    dismissible: false,
  },
];

const REPLY_TEMPLATES = [
  {
    label: 'Wire Cleared',
    category: 'wire' as SecureMessageCategory,
    subject: 'Domestic Wire Transfer Released',
    body: 'Hello — Chase Wire Operations has verified your instructions and released your wire transfer via Fedwire. Your reference confirmation is now posted to your checking ledger.',
  },
  {
    label: 'Dispute Update',
    category: 'dispute' as SecureMessageCategory,
    subject: 'Update on Your Card Billing Dispute',
    body: 'Thank you for contacting Chase Card Services. We have reviewed the documentation on your disputed transaction and issued permanent credit to your statement balance.',
  },
  {
    label: 'Tax Document Ready',
    category: 'account' as SecureMessageCategory,
    subject: 'Annual Form 1099-INT & Monthly Statements Ready',
    body: 'Your Chase monthly account statements and annual IRS Form 1099-INT / Form 1098 summaries are available under Statements & Documents for immediate viewing or PDF printing.',
  },
];

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '•';
  return ((parts[0][0] || '') + (parts[1]?.[0] || '')).toUpperCase();
}

function bubbleTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export const MessagesSupportTab: React.FC<MessagesSupportTabProps> = ({
  users,
  token,
  selectedUser,
  threads,
  readOnly,
  canSendMessages,
  isSuperAdmin,
  canAssignOwners,
  canEditSupportContact,
  ownSupportContact,
  ownAway,
  ownCoverageAdminId,
  coverageOptions = [],
  admins = [],
  ownLinkedUserId = null,
  onRefresh,
  onSaveSupportContact,
  onSaveCoverage,
  onSelectUser,
  onSendAdvisorMessage,
  onMarkThreadRead,
  onUpdateAccountNotice,
}) => {
  const [pickedId, setPickedId] = useState('');
  const activeUserId = pickedId || selectedUser?.id || threads[0]?.userId || users[0]?.id || '';
  const activeThread = threads.find((t) => t.userId === activeUserId) || null;
  const activeNotice = selectedUser?.accountNotice ?? activeThread?.accountNotice ?? null;

  const [subject, setSubject] = useState('Support');
  const [category, setCategory] = useState<SecureMessageCategory>('general');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState('');
  const [queue, setQueue] = useState('all');
  const [savedReplies, setSavedReplies] = useState<{id:string; label:string; category:SecureMessageCategory; subject:string; body:string}[]>([]);
  const [replyLabel, setReplyLabel] = useState('');
  const [replyError, setReplyError] = useState('');
  const [showTools, setShowTools] = useState(false);
  const [deskOpen, setDeskOpen] = useState(false);
  const [staffFilter, setStaffFilter] = useState('all');
  const [supportEmail, setSupportEmail] = useState(ownSupportContact?.email || '');
  const [supportPhone, setSupportPhone] = useState(ownSupportContact?.phone || '');
  const [savingContact, setSavingContact] = useState(false);
  const [away, setAway] = useState(Boolean(ownAway));
  const [coverageId, setCoverageId] = useState(ownCoverageAdminId || '');
  const [savingCoverage, setSavingCoverage] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSupportEmail(ownSupportContact?.email || '');
    setSupportPhone(ownSupportContact?.phone || '');
  }, [ownSupportContact?.email, ownSupportContact?.phone]);

  useEffect(() => {
    setAway(Boolean(ownAway));
    setCoverageId(ownCoverageAdminId || '');
  }, [ownAway, ownCoverageAdminId]);

  useEffect(() => {
    let active = true;
    adminFetch<{replies: typeof savedReplies}>('/api/admin/replies', {}, token).then(r => { if (active) setSavedReplies(r.replies); }).catch(e => { if (active) setReplyError(e.message); });
    return () => { active = false; };
  }, [token]);
  const storeReplies = async (replies: typeof savedReplies) => { try { setReplyError(''); const r = await adminFetch<{replies: typeof savedReplies}>('/api/admin/replies', {method:'PUT', body:JSON.stringify({replies})}, token); setSavedReplies(r.replies); } catch (e) { setReplyError(e instanceof Error ? e.message : 'Could not save replies'); } };

  const [bannerTone, setBannerTone] = useState<'info' | 'warning' | 'urgent' | 'success'>(
    activeNotice?.tone || 'info'
  );
  const [bannerTitle, setBannerTitle] = useState(activeNotice?.title || '');
  const [bannerMessage, setBannerMessage] = useState(activeNotice?.message || '');
  const [bannerDismissible, setBannerDismissible] = useState(
    activeNotice?.dismissible !== undefined ? activeNotice.dismissible : true
  );
  const [savingBanner, setSavingBanner] = useState(false);

  useEffect(() => {
    setBannerTone(activeNotice?.tone || 'info');
    setBannerTitle(activeNotice?.title || '');
    setBannerMessage(activeNotice?.message || '');
    setBannerDismissible(activeNotice?.dismissible !== undefined ? activeNotice.dismissible : true);
  }, [activeUserId, activeNotice?.id]);

  useEffect(() => {
    if (activeThread && activeThread.unreadForAdmin > 0 && !readOnly) {
      onMarkThreadRead(activeThread.userId).catch(() => undefined);
    }
  }, [activeThread?.userId, activeThread?.unreadForAdmin]);

  const chronological = useMemo(() => {
    const msgs = activeThread?.messages || selectedUser?.messages || [];
    return [...msgs].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }, [activeThread?.messages, selectedUser?.messages]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [activeUserId, chronological.length, chronological[chronological.length - 1]?.id]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeUserId || !body.trim()) return;
    setSending(true);
    try {
      await onSendAdvisorMessage(activeUserId, {
        subject: subject.trim() || 'Support',
        category,
        body: body.trim(),
      });
      setBody('');
    } finally {
      setSending(false);
    }
  };

  const handlePublishBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUserId || !bannerTitle.trim() || !bannerMessage.trim()) return;
    setSavingBanner(true);
    try {
      await onUpdateAccountNotice(activeUserId, {
        tone: bannerTone,
        title: bannerTitle.trim(),
        message: bannerMessage.trim(),
        dismissible: bannerDismissible,
      });
    } finally {
      setSavingBanner(false);
    }
  };

  const handleClearBanner = async () => {
    if (!activeUserId) return;
    setSavingBanner(true);
    try {
      await onUpdateAccountNotice(activeUserId, null);
      setBannerTitle('');
      setBannerMessage('');
    } finally {
      setSavingBanner(false);
    }
  };

  const saveSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveSupportContact || !supportEmail.trim() || !supportPhone.trim()) return;
    setSavingContact(true);
    try {
      await onSaveSupportContact(supportEmail.trim(), supportPhone.trim());
    } finally {
      setSavingContact(false);
    }
  };

  const staffDesks = useMemo(
    () =>
      admins.filter(
        (a) => !a.protected && a.status === 'active' && (a.role === 'admin' || a.role === 'auditor')
      ),
    [admins]
  );

  const list = (() => {
    const byId = new Map<string, AdminMessageThread>();
    for (const u of users) {
      byId.set(u.id, {
        userId: u.id,
        username: u.username,
        fullName: u.fullName,
        email: u.email,
        status: u.status,
        unreadForAdmin: 0,
        supportStatus: 'open',
        accountNotice: null,
        lastMessageAt: u.createdAt,
        messages: [] as SecureMessage[],
        ownerAdminId: u.ownerAdminId,
        ownerName: undefined,
        covering: false,
        ownProfile: ownLinkedUserId ? u.id === ownLinkedUserId : false,
      });
    }
    for (const t of threads) byId.set(t.userId, t);
    return [...byId.values()];
  })().filter((t) => {
    if (isSuperAdmin && staffFilter !== 'all') {
      if (staffFilter === 'root' && t.ownerAdminId) return false;
      if (staffFilter !== 'root' && t.ownerAdminId !== staffFilter) return false;
    }
    if (queue === 'unread' ? t.unreadForAdmin <= 0 : queue !== 'all' && (t.supportStatus || 'open') !== queue) return false;
    return `${t.fullName} ${t.username} ${t.messages.map((m) => `${m.subject} ${m.body}`).join(' ')}`
      .toLowerCase()
      .includes(search.toLowerCase());
  });

  return (
    <div className="space-y-4">
      <DesktopAlertsBanner />
      {canEditSupportContact && onSaveSupportContact && (
        <Card className="p-4">
          <CardHeader
            title="Your support number"
            subtitle="Customers assigned to you see this email and phone in their message center — the same way they would save a contact."
          />
          <form onSubmit={saveSupport} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-gray-600 dark:text-gray-300">Support email</span>
              <TextInput
                type="email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                placeholder="you@example.com"
                disabled={readOnly}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-gray-600 dark:text-gray-300">Support phone</span>
              <TextInput
                type="tel"
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
                placeholder="(305) 555-0192"
                disabled={readOnly}
              />
            </label>
            <div className="flex items-end">
              <Btn type="submit" variant="primary" size="sm" disabled={readOnly || savingContact || !supportEmail.trim() || !supportPhone.trim()}>
                <Phone className="h-3.5 w-3.5" />
                {savingContact ? 'Saving…' : 'Save for my customers'}
              </Btn>
            </div>
          </form>
        </Card>
      )}

      {canEditSupportContact && onSaveCoverage && (
        <Card className="p-4">
          <CardHeader
            title="Desk coverage"
            subtitle="When you are away, the person you pick sees your customer chats and they see that person's number. Ownership does not change."
          />
          <form
            className="mt-3 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!onSaveCoverage) return;
              setSavingCoverage(true);
              void onSaveCoverage(away, coverageId || null).finally(() => setSavingCoverage(false));
            }}
          >
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-200">
              <input
                type="checkbox"
                checked={away}
                disabled={readOnly}
                onChange={(e) => setAway(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-[#117ACA]"
              />
              I'm away
            </label>
            <label className="block min-w-[220px] flex-1">
              <span className="mb-1 block text-[11px] font-medium text-gray-600 dark:text-gray-300">Covers my desk</span>
              <SelectInput value={coverageId} disabled={readOnly} onChange={(e) => setCoverageId(e.target.value)}>
                <option value="">Select a colleague</option>
                {coverageOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fullName} (@{a.username})
                  </option>
                ))}
              </SelectInput>
            </label>
            <Btn type="submit" variant="primary" size="sm" disabled={readOnly || savingCoverage || (away && !coverageId)}>
              {savingCoverage ? 'Saving…' : 'Save coverage'}
            </Btn>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <Card className="p-0 overflow-hidden">
            <div className="border-b border-gray-200 p-4 dark:border-gray-800">
              <CardHeader
                title="Chats"
                subtitle="One conversation per customer — newest messages at the bottom"
              />
            </div>
            <div className="p-3 space-y-2">
              <TextInput aria-label="Search conversations" placeholder="Search customers or messages" value={search} onChange={e => setSearch(e.target.value)} />
              {isSuperAdmin && (
                <SelectInput aria-label="Filter by staff desk" value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)}>
                  <option value="all">All desks</option>
                  <option value="root">Super Administrator</option>
                  {staffDesks.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fullName}
                    </option>
                  ))}
                </SelectInput>
              )}
              <SelectInput aria-label="Filter support queue" value={queue} onChange={e => setQueue(e.target.value)}>
                <option value="all">All chats</option>
                <option value="unread">Unread</option>
                <option value="open">Open</option>
                <option value="pending">Pending</option>
                <option value="resolved">Resolved</option>
              </SelectInput>
            </div>
            <div className="divide-y divide-gray-100 max-h-[680px] overflow-y-auto dark:divide-gray-800">
              {list.length === 0 && (
                <p className="px-5 py-8 text-center text-xs text-gray-500">No conversations match.</p>
              )}
              {list.map((t) => {
                const isSelected = t.userId === activeUserId;
                const last = t.messages[0];
                return (
                  <button
                    key={t.userId}
                    type="button"
                    onClick={() => {
                      setPickedId(t.userId);
                      onSelectUser(t.userId);
                    }}
                    className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EAF3FB] dark:bg-sky-950/40'
                        : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#117ACA] text-[12px] font-bold text-white">
                        {initials(t.fullName)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-bold text-gray-900 dark:text-white">
                            {t.fullName}
                            {t.ownProfile ? (
                              <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#0B5FA5]">
                                {ownLinkedUserId === t.userId ? 'Your profile' : 'Own profile'}
                              </span>
                            ) : null}
                          </span>
                          <span className="shrink-0 text-[10px] text-gray-500">{relTime(t.lastMessageAt)}</span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-gray-600 dark:text-gray-400">
                          {last
                            ? `${last.sender === 'customer' ? '' : 'You: '}${last.body}`
                            : 'No messages yet'}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5">
                          {(isSuperAdmin || t.covering) && t.ownerName && (
                            <span className="truncate text-[10px] text-gray-400">
                              {t.ownProfile
                                ? `${t.linkedAdminName || t.ownerName} · chatting with their user profile`
                                : t.covering
                                  ? `Covering · ${t.ownerName}`
                                  : t.ownerName}
                            </span>
                          )}
                          {t.unreadForAdmin > 0 && <Badge tone="error">{t.unreadForAdmin}</Badge>}
                          {(t.supportStatus || 'open') !== 'open' && <Badge tone="neutral">{t.supportStatus}</Badge>}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        <div className={`lg:col-span-8 ${deskOpen ? 'xl:col-span-5' : ''}`}>
          <Card className="p-0 overflow-hidden flex flex-col min-h-[640px]">
            <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0B5FA5] text-[12px] font-bold text-white">
                {initials(selectedUser?.fullName || activeThread?.fullName || '?')}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-gray-900 dark:text-white">
                  {selectedUser?.fullName || activeThread?.fullName || 'Select a customer'}
                </div>
                <div className="truncate text-[11px] text-gray-500">
                  {activeThread ? `@${activeThread.username}` : 'Open a chat from the list'}
                  {activeThread?.email ? ` · ${activeThread.email}` : ''}
                  {activeThread?.ownProfile
                    ? ownLinkedUserId === activeThread.userId
                      ? ' · your customer login'
                      : ` · ${activeThread.linkedAdminName || activeThread.ownerName} chatting with their user profile`
                    : isSuperAdmin && activeThread?.ownerName
                      ? ` · ${activeThread.ownerName}`
                      : ''}
                </div>
              </div>
              {activeNotice && <Badge tone="warning">Banner live</Badge>}
              {(activeThread?.supportStatus || 'open') !== 'open' && (
                <Badge tone="neutral">{activeThread?.supportStatus}</Badge>
              )}
              {activeUserId && (
                <button
                  type="button"
                  onClick={() => setDeskOpen((v) => !v)}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-full cursor-pointer ${
                    deskOpen ? 'bg-[#EAF3FB] text-[#0B5FA5]' : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800'
                  }`}
                  aria-label={deskOpen ? 'Hide chat details' : 'Show chat details'}
                  aria-pressed={deskOpen}
                >
                  <PanelRight className="h-4 w-4" />
                </button>
              )}
            </div>

            <div
              ref={scroller}
              className="flex-1 space-y-2 overflow-y-auto bg-[#e8eef4] px-4 py-4 dark:bg-slate-950/40"
              style={{ minHeight: 360, maxHeight: 520 }}
            >
              {chronological.length === 0 ? (
                <EmptyState
                  icon={<MessageCircle className="h-5 w-5" />}
                  title="No messages yet"
                  detail="Say hello below. The customer sees this as a private chat with you."
                />
              ) : (
                chronological.map((m) => {
                  const mine = m.sender === 'advisor';
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                          mine
                            ? 'rounded-br-md bg-[#117ACA] text-white'
                            : 'rounded-bl-md bg-white text-gray-900 dark:bg-gray-800 dark:text-gray-100'
                        }`}
                      >
                        {m.subject && m.subject !== 'Support' && m.subject !== 'Account Inquiry' && (
                          <div className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${mine ? 'text-white/80' : 'text-gray-500'}`}>
                            {m.subject}
                          </div>
                        )}
                        <p className="whitespace-pre-line leading-relaxed">{m.body}</p>
                        <div className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${mine ? 'text-white/75' : 'text-gray-400'}`}>
                          <span>{bubbleTime(m.createdAt)}</span>
                          {mine && (m.readByCustomer
                            ? <CheckCheck className="h-3 w-3" />
                            : <Check className="h-3 w-3" />)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleSend} className="border-t border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
              {(savedReplies.length > 0 || !readOnly) && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {savedReplies.map(reply => (
                    <span key={reply.id} className="inline-flex rounded-full border text-[11px] dark:border-gray-700">
                      <button type="button" className="px-2.5 py-1" onClick={() => { setCategory(reply.category); setSubject(reply.subject); setBody(reply.body); }}>{reply.label}</button>
                      {!readOnly && <button type="button" aria-label={`Delete ${reply.label}`} className="pr-2 text-red-700" onClick={() => void storeReplies(savedReplies.filter(r => r.id !== reply.id))}>×</button>}
                    </span>
                  ))}
                  {REPLY_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      disabled={readOnly}
                      onClick={() => { setCategory(tpl.category); setSubject(tpl.subject); setBody(tpl.body); }}
                      className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-[11px] font-semibold text-gray-700 hover:border-[#117ACA] disabled:opacity-50 cursor-pointer dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                    >
                      <Mail className="h-3 w-3 text-[#117ACA]" />
                      {tpl.label}
                    </button>
                  ))}
                </div>
              )}
              {!readOnly && (
                <div className="mb-2 flex gap-2">
                  <TextInput aria-label="Saved reply name" placeholder="Name this reply" value={replyLabel} onChange={e => setReplyLabel(e.target.value)} />
                  <Btn variant="secondary" size="xs" disabled={!replyLabel.trim() || !body.trim() || savedReplies.length >= 25} onClick={() => { void storeReplies([...savedReplies, {id: crypto.randomUUID(), label: replyLabel.trim(), subject, body, category}]); setReplyLabel(''); }}>Save</Btn>
                </div>
              )}
              {replyError && <p className="mb-2 text-xs text-red-700" role="alert">{replyError}</p>}
              <div className="flex items-end gap-2">
                <textarea
                  rows={2}
                  disabled={readOnly || !canSendMessages}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder="Type a message"
                  className="min-h-[44px] flex-1 resize-none rounded-2xl border border-gray-300 bg-gray-50 px-3.5 py-2.5 text-sm text-gray-900 focus:border-[#117ACA] focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
                <Btn
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={readOnly || !canSendMessages || sending || !body.trim() || !activeUserId}
                  className="rounded-full px-3"
                >
                  <Send className="h-4 w-4" />
                  {sending ? '…' : 'Send'}
                </Btn>
              </div>
              {!activeUserId && (
                <p className="mt-2 text-[11px] text-gray-500">Select a customer on the left to start a chat.</p>
              )}
              {activeUserId && !canSendMessages && !readOnly && (
                <p className="mt-2 text-[11px] text-amber-800">Message sending is turned off for this administrator.</p>
              )}
            </form>
          </Card>
        </div>

        {deskOpen && activeUserId && (
          <div className="lg:col-span-12 xl:col-span-3">
            <Card className="p-4 min-h-[640px]">
              <div className="mb-3 flex items-start justify-between gap-2">
                <CardHeader
                  title="Chat details"
                  subtitle="Status and notes for this conversation. The customer never sees this."
                />
                <button
                  type="button"
                  onClick={() => setDeskOpen(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 cursor-pointer dark:hover:bg-gray-800"
                  aria-label="Close chat details"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <CustomerSupportTools
                key={activeUserId}
                userId={activeUserId}
                token={token}
                canAssignOwners={Boolean(canAssignOwners)}
                admins={admins}
                ownerId={activeThread?.ownerAdminId ?? users.find((u) => u.id === activeUserId)?.ownerAdminId}
                status={activeThread?.supportStatus}
                onRefresh={onRefresh || (async () => undefined)}
                readOnly={readOnly}
              />
            </Card>
          </div>
        )}
      </div>

      <Card className="p-4">
        <button
          type="button"
          onClick={() => setShowTools((v) => !v)}
          className="flex w-full items-center justify-between text-left cursor-pointer"
        >
          <CardHeader
            title={`Dashboard banner · ${selectedUser?.fullName || activeThread?.fullName || 'Select a customer'}`}
            subtitle="Optional notice at the top of this customer's online banking (separate from the chat)"
          />
          <ChevronDown className={`h-4 w-4 text-gray-500 transition ${showTools ? 'rotate-180' : ''}`} />
        </button>
        {showTools && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {BANNER_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={readOnly}
                  onClick={() => {
                    setBannerTone(p.tone);
                    setBannerTitle(p.title);
                    setBannerMessage(p.message);
                    setBannerDismissible(p.dismissible);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs font-semibold text-gray-700 hover:border-[#117ACA] disabled:opacity-50 cursor-pointer dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
                >
                  <Sparkles className="h-3 w-3 text-[#117ACA]" />
                  {p.label}
                </button>
              ))}
            </div>
            <form onSubmit={handlePublishBanner} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-gray-600 dark:text-gray-300">Style</span>
                  <SelectInput
                    value={bannerTone}
                    disabled={readOnly}
                    onChange={(e) => setBannerTone(e.target.value as 'info' | 'warning' | 'urgent' | 'success')}
                    className="w-full"
                  >
                    <option value="info">Chase Blue Info</option>
                    <option value="warning">Amber Compliance Hold</option>
                    <option value="urgent">Urgent Security Alert</option>
                    <option value="success">Green Approval / Credit</option>
                  </SelectInput>
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-[11px] font-medium text-gray-600 dark:text-gray-300">Headline</span>
                  <TextInput value={bannerTitle} disabled={readOnly} onChange={(e) => setBannerTitle(e.target.value)} placeholder="e.g., Wire Compliance Verification Required" className="w-full" />
                </label>
              </div>
              <TextInput value={bannerMessage} disabled={readOnly} onChange={(e) => setBannerMessage(e.target.value)} placeholder="Explain what the customer needs to know…" className="w-full" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300">
                  <input type="checkbox" checked={bannerDismissible} disabled={readOnly} onChange={(e) => setBannerDismissible(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-[#117ACA]" />
                  Allow customer to dismiss
                </label>
                <div className="flex items-center gap-2">
                  {activeNotice && (
                    <Btn type="button" variant="secondary" size="sm" disabled={readOnly || savingBanner} onClick={handleClearBanner}>
                      <Trash2 className="h-3.5 w-3.5" /> Clear
                    </Btn>
                  )}
                  <Btn type="submit" variant="primary" size="sm" disabled={readOnly || savingBanner || !bannerTitle.trim() || !bannerMessage.trim()}>
                    <BellRing className="h-3.5 w-3.5" />
                    {savingBanner ? 'Publishing…' : 'Publish banner'}
                  </Btn>
                </div>
              </div>
            </form>
          </div>
        )}
      </Card>
    </div>
  );
};
