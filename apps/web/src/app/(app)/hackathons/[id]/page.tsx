'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatInUserTimezone, getCountdownSummary } from '@mytrack/business-logic';
import { HACKATHON_STATUS_LABELS } from '@mytrack/ui';
import { VoiceInputButton } from '@/components/VoiceInputButton';
import type {
  Hackathon,
  HackathonMember,
  HackathonRound,
  HackathonStatus,
  HackathonSubmission,
} from '@mytrack/types';

export default function HackathonDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [hackathon, setHackathon] = useState<Hackathon | null>(null);
  const [members, setMembers] = useState<HackathonMember[]>([]);
  const [rounds, setRounds] = useState<HackathonRound[]>([]);
  const [submissions, setSubmissions] = useState<HackathonSubmission[]>([]);
  const [loading, setLoading] = useState(true);

  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState('Developer');
  const [subTitle, setSubTitle] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [pitchNotes, setPitchNotes] = useState('');
  const [pitchTemplate, setPitchTemplate] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/hackathons/${id}`);
      if (!res.ok) {
        setHackathon(null);
        return;
      }
      const data = await res.json();
      setHackathon(data.hackathon);
      setMembers(data.members || []);
      setRounds(data.rounds || []);
      setSubmissions(data.submissions || []);
      setPitchNotes(data.hackathon?.pitch_notes || '');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  async function updateStatus(status: HackathonStatus) {
    await fetch(`/api/hackathons/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    await load();
  }

  async function toggleChecklist(roundId: string, itemId: string) {
    await fetch(`/api/hackathons/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_checklist', roundId, itemId }),
    });
    await load();
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault();
    if (!memberName.trim()) return;
    await fetch(`/api/hackathons/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add_member', member_name: memberName, role: memberRole }),
    });
    setMemberName('');
    await load();
  }

  async function addSubmission(e: React.FormEvent) {
    e.preventDefault();
    if (!subTitle.trim()) return;
    await fetch(`/api/hackathons/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_submission',
        title: subTitle,
        repo_url: repoUrl || null,
        demo_url: demoUrl || null,
      }),
    });
    setSubTitle('');
    setRepoUrl('');
    setDemoUrl('');
    await load();
  }

  async function savePitchNotes() {
    await fetch(`/api/hackathons/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pitch_notes: pitchNotes }),
    });
    await load();
  }

  async function generatePitchTemplate() {
    const res = await fetch(`/api/automations/run?mode=hackathon_pitch&hackathonId=${encodeURIComponent(id)}`);
    if (res.ok) {
      const data = await res.json();
      setPitchTemplate(data.template || '');
    }
  }

  if (loading) return <div className="text-[14px] text-[#5f6368]">Loading hackathon workspace...</div>;
  if (!hackathon) return <div className="mt-panel">Hackathon not found.</div>;

  const cd = getCountdownSummary(hackathon.submission_deadline);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/hackathons" className="text-[12px] text-[#5f6368] hover:underline">
            Back to Hackathons
          </Link>
          <h1 className="text-[24px] font-semibold tracking-tight mt-1">{hackathon.name}</h1>
          <p className="text-[14px] text-[#5f6368]">
            {hackathon.organizer} · {hackathon.current_round || 'Round 1'} · Deadline: {formatInUserTimezone(hackathon.submission_deadline)} ({cd.label})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={hackathon.status}
            onChange={(e) => updateStatus(e.target.value as HackathonStatus)}
            aria-label="Update hackathon status"
            className="mt-input w-auto h-9 min-h-0"
          >
            {Object.entries(HACKATHON_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={async () => {
              await fetch(`/api/hackathons/${id}`, { method: 'DELETE' });
              router.push('/hackathons');
            }}
            className="mt-btn text-[#c4242a]"
          >
            Delete
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12 items-start">
        {/* Round Checklist */}
        <section className="lg:col-span-7 mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Round-wise checklist & deliverables</h2>
          {rounds.map((r) => (
            <div key={r.id} className="space-y-2 border border-[#e6e6e6] rounded-md p-3">
              <div className="flex items-center justify-between text-[14px] font-medium">
                <span>
                  Round {r.round_number}: {r.title}
                </span>
                <span className="mt-pill">{r.status.replace(/_/g, ' ')}</span>
              </div>
              <ul className="divide-y divide-[#f0f0f0]">
                {(r.checklist || []).map((item) => (
                  <li key={item.id} className="py-2 flex items-center gap-2.5 text-[13px]">
                    <input
                      type="checkbox"
                      checked={item.done}
                      onChange={() => toggleChecklist(r.id, item.id)}
                      className="h-4 w-4 accent-[#141414]"
                    />
                    <span className={item.done ? 'line-through text-[#6b6b6b]' : ''}>{item.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        {/* Team & Submissions */}
        <section className="lg:col-span-5 space-y-4">
          <div className="mt-panel space-y-3">
            <h2 className="text-[16px] font-semibold">Team roster ({members.length})</h2>
            <form onSubmit={addMember} className="flex gap-2">
              <input value={memberName} onChange={(e) => setMemberName(e.target.value)} placeholder="Member name" className="mt-input" />
              <input value={memberRole} onChange={(e) => setMemberRole(e.target.value)} placeholder="Role" className="mt-input max-w-[120px]" />
              <button type="submit" className="mt-btn primary">Add</button>
            </form>
            {members.length === 0 ? (
              <p className="text-[12px] text-[#5f6368]">No team members listed yet.</p>
            ) : (
              <ul className="divide-y divide-[#f0f0f0] text-[13px]">
                {members.map((m) => (
                  <li key={m.id} className="py-1.5 flex justify-between">
                    <span className="font-medium">{m.member_name}</span>
                    <span className="text-[#5f6368]">{m.role}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-panel space-y-3">
            <h2 className="text-[16px] font-semibold">Submissions & links</h2>
            <form onSubmit={addSubmission} className="space-y-2">
              <input value={subTitle} onChange={(e) => setSubTitle(e.target.value)} placeholder="Submission title" className="mt-input" />
              <input value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder="GitHub repo URL" className="mt-input" />
              <input value={demoUrl} onChange={(e) => setDemoUrl(e.target.value)} placeholder="Live demo URL" className="mt-input" />
              <button type="submit" className="mt-btn primary w-full">Log submission</button>
            </form>
            {submissions.map((s) => (
              <div key={s.id} className="rounded border border-[#e6e6e6] p-2.5 text-[13px] space-y-1">
                <div className="font-medium">{s.title}</div>
                {s.repo_url && <div className="text-[12px] text-[#1d5fbf] truncate">{s.repo_url}</div>}
                {s.demo_url && <div className="text-[12px] text-[#5f6368] truncate">{s.demo_url}</div>}
              </div>
            ))}
          </div>

          <div className="mt-panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold">Pitch & presentation notes</h2>
              <div className="flex items-center gap-2">
                <VoiceInputButton
                  compact
                  onTranscript={(spoken) => setPitchNotes((prev) => (prev ? `${prev} ${spoken}` : spoken))}
                />
                <button type="button" onClick={generatePitchTemplate} className="mt-btn h-8 text-[12px]">
                  Generate Pitch Outline
                </button>
              </div>
            </div>
            <textarea
              rows={4}
              value={pitchNotes}
              onChange={(e) => setPitchNotes(e.target.value)}
              placeholder="Problem, architecture, impact, and demo script..."
              className="mt-input"
            />
            <button type="button" onClick={savePitchNotes} className="mt-btn">Save pitch notes</button>
            {pitchTemplate && (
              <pre className="whitespace-pre-wrap rounded border border-[#e6e6e6] bg-[#f8f8f8] p-3 text-[12px] font-sans">
                {pitchTemplate}
              </pre>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
