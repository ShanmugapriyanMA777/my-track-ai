'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getCountdownSummary } from '@mytrack/business-logic';
import { HACKATHON_STATUS_LABELS } from '@mytrack/ui';
import type { Hackathon, HackathonStatus } from '@mytrack/types';

const ALL_STATUSES = Object.keys(HACKATHON_STATUS_LABELS) as HackathonStatus[];

export default function HackathonsPage() {
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [organizer, setOrganizer] = useState('');
  const [deadline, setDeadline] = useState('');
  const [status, setStatus] = useState<HackathonStatus>('registered');
  const [teamName, setTeamName] = useState('');
  const [eventUrl, setEventUrl] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/hackathons');
      if (res.ok) setHackathons(((await res.json()) as { hackathons: Hackathon[] }).hackathons || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function createHackathon(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !organizer.trim()) return;
    await fetch('/api/hackathons', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        organizer: organizer.trim(),
        submission_deadline: deadline ? new Date(deadline).toISOString() : null,
        status,
        team_name: teamName || null,
        event_url: eventUrl || null,
        platform_source: 'manual',
      }),
    });
    setName('');
    setOrganizer('');
    setDeadline('');
    setTeamName('');
    setEventUrl('');
    await load();
  }

  const visible = statusFilter === 'all' ? hackathons : hackathons.filter((h) => h.status === statusFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Hackathons</h1>
          <p className="text-[14px] text-[#5f6368]">
            Track registrations, rounds, team rosters, submission checklists, and deadline countdowns.
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter hackathons by status"
          className="mt-input w-auto h-9 min-h-0"
        >
          <option value="all">All statuses ({hackathons.length})</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {HACKATHON_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      {/* Add Hackathon */}
      <form onSubmit={createHackathon} className="mt-panel grid gap-3 sm:grid-cols-12 items-end">
        <div className="sm:col-span-3 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="hack-name">Hackathon name</label>
          <input id="hack-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Smart India Hackathon" className="mt-input" />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="hack-org">Organizer</label>
          <input id="hack-org" required value={organizer} onChange={(e) => setOrganizer(e.target.value)} placeholder="Unstop / IEEE" className="mt-input" />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="hack-status">Status</label>
          <select id="hack-status" value={status} onChange={(e) => setStatus(e.target.value as HackathonStatus)} className="mt-input">
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {HACKATHON_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-3 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="hack-deadline">Submission deadline</label>
          <input id="hack-deadline" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-input" />
        </div>
        <div className="sm:col-span-2">
          <button type="submit" className="mt-btn primary w-full">Track hackathon</button>
        </div>
        <div className="sm:col-span-6 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="hack-team">Team name (optional)</label>
          <input id="hack-team" value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="ByteBuilders" className="mt-input" />
        </div>
        <div className="sm:col-span-6 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="hack-url">Event URL (optional)</label>
          <input id="hack-url" type="url" value={eventUrl} onChange={(e) => setEventUrl(e.target.value)} placeholder="https://unstop.com/..." className="mt-input" />
        </div>
      </form>

      {/* Hackathon List */}
      <section className="mt-panel">
        {loading ? (
          <div className="text-[13px] text-[#5f6368]">Loading hackathons...</div>
        ) : visible.length === 0 ? (
          <div className="rounded-md border border-dashed border-[#d4d4d4] p-6 text-center text-[13px] text-[#5f6368]">
            No hackathons match this view. Track one above or import a registration email in Communication Inbox.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="mt-table">
              <thead>
                <tr>
                  <th>Hackathon</th>
                  <th>Organizer & Source</th>
                  <th>Round</th>
                  <th>Status</th>
                  <th className="num">Countdown</th>
                  <th className="num">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((h) => {
                  const cd = getCountdownSummary(h.submission_deadline);
                  return (
                    <tr key={h.id}>
                      <td>
                        <Link href={`/hackathons/${h.id}`} className="font-medium text-[#0a0a0a] hover:text-[#1d5fbf] hover:underline">
                          {h.name}
                        </Link>
                        {h.team_name && <div className="text-[12px] text-[#5f6368]">Team: {h.team_name}</div>}
                      </td>
                      <td>
                        <div>{h.organizer}</div>
                        <div className="text-[12px] text-[#6b6b6b]">Source: {h.platform_source}</div>
                      </td>
                      <td>{h.current_round || 'Round 1'}</td>
                      <td>
                        <span className="mt-pill accent">{HACKATHON_STATUS_LABELS[h.status] || h.status}</span>
                      </td>
                      <td className="num">
                        <span className={cd.isUrgent ? 'text-[#c4242a] font-medium' : 'text-[#5f6368]'}>
                          {cd.label}
                        </span>
                      </td>
                      <td className="num">
                        <Link href={`/hackathons/${h.id}`} className="mt-btn h-7 px-2.5 text-[12px]">
                          Workspace
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
