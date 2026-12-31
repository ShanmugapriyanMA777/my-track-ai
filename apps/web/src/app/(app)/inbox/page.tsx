'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatInUserTimezone, formatRelativeTime } from '@mytrack/business-logic';
import type { AutomationApproval, ImportedMessage, InboxCategory, InboxProvider, SuggestedActionType } from '@mytrack/types';
import { VoiceInputButton } from '@/components/VoiceInputButton';

const FILTERS: Array<{ id: 'all' | InboxCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'hackathons', label: 'Hackathons' },
  { id: 'projects', label: 'Projects' },
  { id: 'deadlines', label: 'Deadlines' },
  { id: 'career', label: 'Career' },
  { id: 'education', label: 'Education' },
  { id: 'personal', label: 'Personal' },
  { id: 'important', label: 'Important' },
];

export default function CommunicationInboxPage() {
  const [filter, setFilter] = useState<'all' | InboxCategory>('all');
  const [messages, setMessages] = useState<ImportedMessage[]>([]);
  const [approvals, setApprovals] = useState<AutomationApproval[]>([]);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showImport, setShowImport] = useState(false);

  // Import / Share Message Form (for authorized exports, .eml, Unstop links, WhatsApp shares)
  const [provider, setProvider] = useState<InboxProvider>('gmail');
  const [senderName, setSenderName] = useState('');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  // Inline Edit Modal state for Approval
  const [editTitle, setEditTitle] = useState('');
  const [editAction, setEditAction] = useState<SuggestedActionType>('create_task');
  const [editingApproval, setEditingApproval] = useState(false);
  const [gmailStatus, setGmailStatus] = useState<{
    status: string;
    accountEmail: string | null;
    lastSyncedAt: string | null;
  } | null>(null);
  const [syncingGmail, setSyncingGmail] = useState(false);

  async function load(activeFilter = filter) {
    setLoading(true);
    try {
      const res = await fetch(`/api/inbox?filter=${activeFilter}`);
      if (res.ok) {
        const data = (await res.json()) as {
          messages: ImportedMessage[];
          approvals: AutomationApproval[];
        };
        setMessages(data.messages || []);
        setApprovals(data.approvals || []);
        if (!selectedMsgId && data.messages?.[0]) {
          setSelectedMsgId(data.messages[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(filter);
  }, [filter]);

  useEffect(() => {
    let active = true;
    fetch('/api/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'auto_sync_if_stale' }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (!active || !res) return;
        if (res.connection) {
          setGmailStatus({
            status: res.connection.status,
            accountEmail: res.connection.account_email ?? null,
            lastSyncedAt: res.connection.last_synced_at ?? null,
          });
        }
        if (res.synced && res.result?.itemsCreated > 0) {
          setStatusFeedback(res.result.message);
          void load(filter);
        } else if (res.reason === 'error' && res.error) {
          setStatusFeedback(`Gmail sync notice: ${res.error}`);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function syncGmailNow(rescan = false) {
    setSyncingGmail(true);
    setStatusFeedback(null);
    try {
      const res = await fetch('/api/integrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_now', provider: 'gmail', rescan }),
      });
      const json = await res.json();
      setStatusFeedback(json.error || json.message || 'Gmail check finished.');
      await load(filter);
      const intRes = await fetch('/api/integrations');
      if (intRes.ok) {
        const intData = await intRes.json();
        const g = (intData.connections || []).find((c: { provider: string }) => c.provider === 'gmail');
        if (g) {
          setGmailStatus({ status: g.status, accountEmail: g.account_email ?? null, lastSyncedAt: g.last_synced_at ?? null });
        }
      }
    } finally {
      setSyncingGmail(false);
    }
  }

  const selectedMessage = messages.find((m) => m.id === selectedMsgId) || messages[0] || null;
  const linkedApproval = selectedMessage
    ? approvals.find((a) => a.message_id === selectedMessage.id) || null
    : null;

  async function ingestMessage(e: React.FormEvent) {
    e.preventDefault();
    setStatusFeedback(null);
    const res = await fetch('/api/inbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider,
        sender_name: senderName,
        subject,
        body_text: bodyText,
        source_url: sourceUrl || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusFeedback(data.error || 'Import failed.');
      return;
    }
    if (data.duplicate) {
      setStatusFeedback('Duplicate message detected and skipped safely.');
    } else {
      setStatusFeedback(
        data.conflictDetected
          ? 'Imported with deadline conflict warning — review carefully before approving.'
          : 'Message parsed by rules and queued for approval.'
      );
      setSenderName('');
      setSubject('');
      setBodyText('');
      setSourceUrl('');
      setShowImport(false);
      if (data.message?.id) setSelectedMsgId(data.message.id);
    }
    await load(filter);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        const res = await fetch('/api/inbox', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: parsed }),
        });
        const info = await res.json();
        setStatusFeedback(`Imported ${info.created} records (${info.duplicates} duplicates skipped, ${info.conflicts} conflicts).`);
        await load(filter);
        return;
      }
    } catch {
      // Treat as raw .eml / plain text notification
    }
    setSenderName(file.name);
    setSubject(file.name.replace(/\.(eml|txt|ics)$/i, ''));
    setBodyText(text.slice(0, 8000));
    setShowImport(true);
  }

  async function decide(
    approvalId: string,
    decision: 'approve' | 'edit' | 'reject',
    overrideAction?: SuggestedActionType,
    editedPayload?: Record<string, unknown>
  ) {
    const res = await fetch(`/api/inbox/approvals/${approvalId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision,
        action_type: overrideAction,
        edited_payload: editedPayload,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStatusFeedback(
        decision === 'reject'
          ? 'Suggestion rejected.'
          : `Saved as ${data.createdEntityType || 'record'} after your explicit confirmation.`
      );
      setEditingApproval(false);
      await load(filter);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Communication Inbox</h1>
          <p className="text-[14px] text-[#5f6368]">
            Unified rule-based triage for Gmail, Unstop updates, WhatsApp shares, Calendar, and GitHub. Every action requires your approval.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="mt-btn cursor-pointer">
            <span>Import file (.json / .eml)</span>
            <input type="file" accept=".json,.eml,.txt" onChange={handleFileUpload} className="sr-only" />
          </label>
          <button type="button" onClick={() => setShowImport((v) => !v)} className="mt-btn primary">
            {showImport ? 'Close capture form' : 'Capture / Share message'}
          </button>
        </div>
      </div>

      {statusFeedback && (
        <div className="rounded-md border border-[#e6e6e6] bg-white px-4 py-2.5 text-[13px] text-[#0a0a0a]">
          {statusFeedback}
        </div>
      )}

      <div className="mt-panel py-2.5 px-4 flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <div className="text-[#5f6368]">
          {gmailStatus?.status === 'connected' ? (
            <>
              Tracking Gmail ID: <span className="font-medium text-[#0a0a0a]">{gmailStatus.accountEmail || 'Connected'}</span>
              {' · '}
              <span className="num">
                Last sync: {gmailStatus.lastSyncedAt ? formatRelativeTime(gmailStatus.lastSyncedAt) : 'Pending'}
              </span>
            </>
          ) : (
            <>Gmail tracking is not active yet. Connect your Gmail ID or paste emails manually below.</>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {gmailStatus?.status === 'connected' ? (
            <>
              <button type="button" onClick={() => syncGmailNow(false)} disabled={syncingGmail} className="mt-btn h-8 text-[12px]">
                {syncingGmail ? 'Syncing...' : 'Sync Gmail Now'}
              </button>
              <button type="button" onClick={() => syncGmailNow(true)} disabled={syncingGmail} className="mt-btn h-8 text-[12px]">
                Rescan 30d
              </button>
            </>
          ) : (
            <Link href="/integrations" className="mt-btn h-8 text-[12px]">
              Connect Gmail ID
            </Link>
          )}
        </div>
      </div>

      {showImport && (
        <form onSubmit={ingestMessage} className="mt-panel grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3 space-y-1">
            <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="in-prov">Source provider</label>
            <select id="in-prov" value={provider} onChange={(e) => setProvider(e.target.value as InboxProvider)} className="mt-input">
              <option value="gmail">Gmail</option>
              <option value="unstop">Unstop Notification</option>
              <option value="whatsapp_share">WhatsApp Share-to-App</option>
              <option value="whatsapp_notification">WhatsApp Notification</option>
              <option value="google_calendar">Google Calendar</option>
              <option value="github">GitHub</option>
              <option value="manual_import">Manual Import</option>
            </select>
          </div>
          <div className="sm:col-span-4 space-y-1">
            <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="in-sender">Sender / Organization</label>
            <input id="in-sender" required value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder="Unstop Team / Mentor" className="mt-input" />
          </div>
          <div className="sm:col-span-5 space-y-1">
            <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="in-subj">Subject / Headline</label>
            <input id="in-subj" required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Registration confirmed for BuildIndia Hackathon" className="mt-input" />
          </div>
          <div className="sm:col-span-8 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="in-body">Message content (treated as untrusted data)</label>
              <VoiceInputButton
                compact
                onTranscript={(spoken) => setBodyText((prev) => (prev ? `${prev} ${spoken}` : spoken))}
              />
            </div>
            <textarea id="in-body" rows={3} required value={bodyText} onChange={(e) => setBodyText(e.target.value)} placeholder="Paste email confirmation, Unstop round notice, or shared WhatsApp message with deadline dates..." className="mt-input" />
          </div>
          <div className="sm:col-span-4 space-y-2 flex flex-col justify-between">
            <div className="space-y-1">
              <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="in-url">Source URL (optional)</label>
              <input id="in-url" type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://unstop.com/..." className="mt-input" />
            </div>
            <button type="submit" className="mt-btn primary w-full">Parse & queue for approval</button>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex gap-5 border-b border-[#e6e6e6] text-[14px] overflow-x-auto">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`pb-2.5 whitespace-nowrap border-b-2 ${
              filter === f.id ? 'border-[#141414] text-[#0a0a0a] font-medium' : 'border-transparent text-[#5f6368]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Inbox Triage Master-Detail */}
      {loading ? (
        <div className="text-[13px] text-[#5f6368]">Loading Communication Inbox...</div>
      ) : messages.length === 0 ? (
        <div className="mt-panel py-10 text-center space-y-2">
          <div className="text-[15px] font-medium">Inbox is empty in this filter</div>
          <p className="text-[13px] text-[#5f6368] max-w-lg mx-auto">
            Connect Gmail or GitHub in Integrations, share a message from Android WhatsApp, or use Capture / Share message above to extract tasks and deadlines.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12 items-start">
          {/* Left list */}
          <div className="lg:col-span-5 mt-panel p-0 overflow-hidden divide-y divide-[#f0f0f0]">
            {messages.map((m) => {
              const selected = selectedMessage?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSelectedMsgId(m.id);
                    setEditingApproval(false);
                  }}
                  className={`w-full text-left px-4 py-3 transition-colors ${
                    selected ? 'bg-[#ebebeb]' : 'bg-white hover:bg-[#f8f8f8]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`text-[14px] truncate ${m.is_read ? 'font-normal' : 'font-semibold'}`}>
                      {m.sender_name}
                    </span>
                    <span className="text-[12px] text-[#6b6b6b] shrink-0 num">
                      {formatRelativeTime(m.received_at)}
                    </span>
                  </div>
                  <div className="text-[13px] text-[#0a0a0a] truncate mt-0.5">{m.subject}</div>
                  <div className="flex items-center gap-2 mt-1.5 text-[11px]">
                    <span className="mt-pill">{m.provider.replace(/_/g, ' ')}</span>
                    <span className="mt-pill accent">{m.category}</span>
                    {m.conflict_detected && <span className="mt-pill neg">Date conflict</span>}
                    <span className="text-[#6b6b6b] ml-auto num">{m.triage_status}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right detail & approval workflow */}
          {selectedMessage && (
            <div className="lg:col-span-7 mt-panel space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#f0f0f0] pb-3">
                <div>
                  <div className="text-[12px] text-[#5f6368]">
                    {selectedMessage.provider.replace(/_/g, ' ')} · {selectedMessage.sender_name} ·{' '}
                    <span className="num">{formatInUserTimezone(selectedMessage.received_at)}</span>
                  </div>
                  <h2 className="text-[18px] font-semibold mt-1">{selectedMessage.subject}</h2>
                </div>
                <span className="mt-pill num">Confidence {Math.round(selectedMessage.confidence_score * 100)}%</span>
              </div>

              {selectedMessage.conflict_detected && (
                <div className="rounded-md border border-[#fde68a] bg-[#fffbeb] p-3 text-[13px] text-[#92400e]">
                  <div className="font-semibold">Schedule / deadline conflict detected</div>
                  <p className="mt-0.5">{selectedMessage.conflict_details?.message || 'Incoming date differs from existing record.'}</p>
                </div>
              )}

              <div className="rounded-md border border-[#e6e6e6] bg-[#f8f8f8] p-3 space-y-1">
                <div className="text-[12px] font-medium text-[#5f6368]">Extracted Summary</div>
                <p className="text-[14px] text-[#0a0a0a]">{selectedMessage.extracted_summary || selectedMessage.body_preview}</p>
              </div>

              <div className="space-y-1">
                <div className="text-[12px] font-medium text-[#5f6368]">Original source preview</div>
                <div className="rounded-md border border-[#e6e6e6] p-3 text-[13px] whitespace-pre-wrap text-[#0a0a0a] max-h-48 overflow-y-auto">
                  {selectedMessage.raw_excerpt || selectedMessage.body_preview}
                </div>
                {selectedMessage.source_url && (
                  <div className="text-[12px] text-[#1d5fbf] truncate pt-1">
                    Source link: {selectedMessage.source_url}
                  </div>
                )}
              </div>

              {linkedApproval && (
                <div className="border-t border-[#f0f0f0] pt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13px] font-semibold">
                        Suggested action: {linkedApproval.action_type.replace(/_/g, ' ')}
                      </div>
                      <div className="text-[12px] text-[#5f6368]">
                        Status: {linkedApproval.status}
                        {linkedApproval.created_entity_type ? ` -> Created ${linkedApproval.created_entity_type}` : ''}
                      </div>
                    </div>
                  </div>

                  {editingApproval && (
                    <div className="rounded-md border border-[#e6e6e6] p-3 space-y-2 bg-[#f8f8f8]">
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="mt-input"
                        aria-label="Edited title"
                      />
                      <select
                        value={editAction}
                        onChange={(e) => setEditAction(e.target.value as SuggestedActionType)}
                        className="mt-input"
                        aria-label="Target entity action"
                      >
                        <option value="create_task">Create Task</option>
                        <option value="create_reminder">Create Reminder</option>
                        <option value="add_hackathon">Add Hackathon</option>
                        <option value="add_project_update">Add Project Update</option>
                        <option value="add_calendar_event">Add Calendar Event</option>
                        <option value="add_career_opportunity">Add Career Opportunity</option>
                      </select>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => decide(linkedApproval.id, 'edit', editAction, { title: editTitle })}
                          className="mt-btn primary"
                        >
                          Confirm & Save
                        </button>
                        <button type="button" onClick={() => setEditingApproval(false)} className="mt-btn">
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {linkedApproval.status === 'pending' && !editingApproval && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => decide(linkedApproval.id, 'approve')}
                        className="mt-btn primary"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditTitle(linkedApproval.title);
                          setEditAction(linkedApproval.action_type);
                          setEditingApproval(true);
                        }}
                        className="mt-btn"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => decide(linkedApproval.id, 'approve', 'create_task')}
                        className="mt-btn"
                      >
                        Create Task
                      </button>
                      <button
                        type="button"
                        onClick={() => decide(linkedApproval.id, 'approve', 'create_reminder')}
                        className="mt-btn"
                      >
                        Create Reminder
                      </button>
                      <button
                        type="button"
                        onClick={() => decide(linkedApproval.id, 'approve', 'add_hackathon')}
                        className="mt-btn"
                      >
                        Add Hackathon
                      </button>
                      <button
                        type="button"
                        onClick={() => decide(linkedApproval.id, 'approve', 'add_career_opportunity')}
                        className="mt-btn"
                      >
                        Add Career
                      </button>
                      <button
                        type="button"
                        onClick={() => decide(linkedApproval.id, 'reject')}
                        className="mt-btn text-[#c4242a]"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
