'use client';

import React, { useEffect, useState } from 'react';
import { formatInUserTimezone } from '@mytrack/business-logic';
import { MinimalBarChart } from '@/components/MinimalCharts';
import type { Certification, Examination, StudySession, Subject } from '@mytrack/types';

export default function EducationPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [exams, setExams] = useState<Examination[]>([]);
  const [certs, setCerts] = useState<Certification[]>([]);

  const [subjectName, setSubjectName] = useState('');
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState('45');
  const [examTitle, setExamTitle] = useState('');
  const [examDate, setExamDate] = useState('');
  const [certTitle, setCertTitle] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [studyReport, setStudyReport] = useState<string | null>(null);

  async function load() {
    const res = await fetch('/api/education');
    if (res.ok) {
      const data = await res.json();
      setSubjects(data.subjects || []);
      setSessions(data.studySessions || []);
      setExams(data.examinations || []);
      setCerts(data.certifications || []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function postKind(payload: Record<string, unknown>) {
    await fetch('/api/education', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await load();
  }

  async function fetchStudyReport() {
    const res = await fetch('/api/automations/run?mode=study_summary');
    if (res.ok) {
      const data = await res.json();
      setStudyReport(data.summary || '');
    }
  }

  const totalHours = (sessions.reduce((acc, s) => acc + s.duration_minutes, 0) / 60).toFixed(1);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Education</h1>
          <p className="text-[14px] text-[#5f6368]">Subjects, study sessions, examinations, certifications, and study-hour analytics.</p>
        </div>
        <button type="button" onClick={fetchStudyReport} className="mt-btn primary">
          Weekly Study Report
        </button>
      </div>

      {studyReport && (
        <div className="mt-panel">
          <div className="text-[13px] font-semibold text-[#1d5fbf] mb-1">Weekly study report</div>
          <pre className="whitespace-pre-wrap text-[13px] font-sans">{studyReport}</pre>
        </div>
      )}

      <section className="mt-kpis">
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Subjects tracked</div>
          <div className="mt-1 text-[26px] font-medium num">{subjects.length}</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Total study hours</div>
          <div className="mt-1 text-[26px] font-medium num">{totalHours} hrs</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Upcoming exams</div>
          <div className="mt-1 text-[26px] font-medium num">{exams.filter((e) => e.status === 'upcoming').length}</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Certifications</div>
          <div className="mt-1 text-[26px] font-medium num">{certs.length}</div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-12 items-start">
        <section className="lg:col-span-6 mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Study sessions & subjects</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!subjectName.trim()) return;
              await postKind({ kind: 'subject', name: subjectName.trim() });
              setSubjectName('');
            }}
            className="flex gap-2"
          >
            <input value={subjectName} onChange={(e) => setSubjectName(e.target.value)} placeholder="Add subject (e.g. Operating Systems)" className="mt-input" />
            <button type="submit" className="mt-btn">Add subject</button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!topic.trim()) return;
              await postKind({ kind: 'study_session', topic: topic.trim(), duration_minutes: Number(duration) });
              setTopic('');
            }}
            className="flex flex-wrap gap-2"
          >
            <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Log study topic" className="mt-input flex-1" />
            <input type="number" value={duration} onChange={(e) => setDuration(e.target.value)} className="mt-input w-24 num" />
            <button type="submit" className="mt-btn primary">Log session</button>
          </form>

          <MinimalBarChart
            labels={sessions.slice(0, 7).reverse().map((s) => s.studied_at.slice(5, 10))}
            values={sessions.slice(0, 7).reverse().map((s) => s.duration_minutes)}
            unit="m"
            ariaLabel="Recent study session minutes"
          />
        </section>

        <section className="lg:col-span-6 mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Examinations & certifications</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!examTitle.trim() || !examDate) return;
              await postKind({ kind: 'examination', title: examTitle.trim(), exam_date: new Date(examDate).toISOString() });
              setExamTitle('');
              setExamDate('');
            }}
            className="flex flex-wrap gap-2"
          >
            <input value={examTitle} onChange={(e) => setExamTitle(e.target.value)} placeholder="Exam / assignment title" className="mt-input flex-1" />
            <input type="datetime-local" value={examDate} onChange={(e) => setExamDate(e.target.value)} className="mt-input w-auto" />
            <button type="submit" className="mt-btn primary">Add exam</button>
          </form>

          <ul className="divide-y divide-[#f0f0f0] text-[13px]">
            {exams.map((ex) => (
              <li key={ex.id} className="py-2 flex justify-between">
                <span className="font-medium">{ex.title}</span>
                <span className="text-[#5f6368] num">{formatInUserTimezone(ex.exam_date)}</span>
              </li>
            ))}
          </ul>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!certTitle.trim() || !certIssuer.trim()) return;
              await postKind({ kind: 'certification', title: certTitle.trim(), issuer: certIssuer.trim() });
              setCertTitle('');
              setCertIssuer('');
            }}
            className="flex flex-wrap gap-2 pt-2 border-t border-[#f0f0f0]"
          >
            <input value={certTitle} onChange={(e) => setCertTitle(e.target.value)} placeholder="Certification title" className="mt-input flex-1" />
            <input value={certIssuer} onChange={(e) => setCertIssuer(e.target.value)} placeholder="Issuer" className="mt-input w-36" />
            <button type="submit" className="mt-btn">Add cert</button>
          </form>
        </section>
      </div>
    </div>
  );
}
