'use client';

import React, { useEffect, useState } from 'react';
import { formatInUserTimezone } from '@mytrack/business-logic';
import type { JobApplication, JobStatus } from '@mytrack/types';

const STATUSES: JobStatus[] = ['saved', 'applied', 'assessment', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn'];

export default function CareerPage() {
  const [apps, setApps] = useState<JobApplication[]>([]);
  const [company, setCompany] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [oppType, setOppType] = useState<'internship' | 'full_time'>('internship');
  const [interviewAt, setInterviewAt] = useState('');
  const [resumeVersion, setResumeVersion] = useState('');

  async function load() {
    const res = await fetch('/api/career');
    if (res.ok) setApps(((await res.json()) as { applications: JobApplication[] }).applications || []);
  }

  useEffect(() => {
    load();
  }, []);

  async function addApplication(e: React.FormEvent) {
    e.preventDefault();
    if (!company.trim() || !roleTitle.trim()) return;
    await fetch('/api/career', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company: company.trim(),
        role_title: roleTitle.trim(),
        opportunity_type: oppType,
        interview_at: interviewAt ? new Date(interviewAt).toISOString() : null,
        resume_version: resumeVersion || null,
      }),
    });
    setCompany('');
    setRoleTitle('');
    setInterviewAt('');
    setResumeVersion('');
    await load();
  }

  async function updateStatus(id: string, status: JobStatus) {
    await fetch('/api/career', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    await load();
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight">Career & Internships</h1>
        <p className="text-[14px] text-[#5f6368]">Track job applications, internships, interview schedules, resume versions, and offers.</p>
      </div>

      <section className="mt-kpis">
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Total tracked</div>
          <div className="mt-1 text-[26px] font-medium num">{apps.length}</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Active pipeline</div>
          <div className="mt-1 text-[26px] font-medium num">
            {apps.filter((a) => ['applied', 'assessment', 'interviewing'].includes(a.status)).length}
          </div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Interviews scheduled</div>
          <div className="mt-1 text-[26px] font-medium num">{apps.filter((a) => Boolean(a.interview_at)).length}</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Offers</div>
          <div className="mt-1 text-[26px] font-medium num">{apps.filter((a) => a.status === 'offer' || a.status === 'accepted').length}</div>
        </div>
      </section>

      <form onSubmit={addApplication} className="mt-panel grid gap-3 sm:grid-cols-12 items-end">
        <div className="sm:col-span-3 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]">Company</label>
          <input required value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Google / Razorpay" className="mt-input" />
        </div>
        <div className="sm:col-span-3 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]">Role title</label>
          <input required value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="SWE Intern" className="mt-input" />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]">Type</label>
          <select value={oppType} onChange={(e) => setOppType(e.target.value as 'internship' | 'full_time')} className="mt-input">
            <option value="internship">Internship</option>
            <option value="full_time">Full-time</option>
          </select>
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]">Interview date</label>
          <input type="datetime-local" value={interviewAt} onChange={(e) => setInterviewAt(e.target.value)} className="mt-input" />
        </div>
        <div className="sm:col-span-2">
          <button type="submit" className="mt-btn primary w-full">Add application</button>
        </div>
      </form>

      <section className="mt-panel overflow-x-auto">
        {apps.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-[#5f6368]">No applications tracked yet.</div>
        ) : (
          <table className="mt-table">
            <thead>
              <tr>
                <th>Company & Role</th>
                <th>Type</th>
                <th>Source</th>
                <th>Interview</th>
                <th>Stage</th>
              </tr>
            </thead>
            <tbody>
              {apps.map((app) => (
                <tr key={app.id}>
                  <td>
                    <div className="font-medium">{app.company}</div>
                    <div className="text-[12px] text-[#5f6368]">{app.role_title}</div>
                  </td>
                  <td className="capitalize">{app.opportunity_type.replace('_', ' ')}</td>
                  <td>{app.source}</td>
                  <td className="num">{app.interview_at ? formatInUserTimezone(app.interview_at) : '—'}</td>
                  <td>
                    <select
                      value={app.status}
                      onChange={(e) => updateStatus(app.id, e.target.value as JobStatus)}
                      className="h-8 rounded border border-[#d4d4d4] px-2 text-[12px]"
                    >
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
