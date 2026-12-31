'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatInUserTimezone } from '@mytrack/business-logic';
import { PROJECT_STATUS_LABELS } from '@mytrack/ui';
import { VoiceInputButton } from '@/components/VoiceInputButton';
import type {
  Project,
  ProjectMilestone,
  ProjectResource,
  ProjectStatus,
  ProjectTask,
  ProjectUpdate,
} from '@mytrack/types';

export default function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [tab, setTab] = useState<'overview' | 'tasks' | 'milestones' | 'resources' | 'activity'>('overview');
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [resources, setResources] = useState<ProjectResource[]>([]);
  const [updates, setUpdates] = useState<ProjectUpdate[]>([]);
  const [loading, setLoading] = useState(true);

  const [taskTitle, setTaskTitle] = useState('');
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [resourceTitle, setResourceTitle] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');
  const [updateTitle, setUpdateTitle] = useState('');
  const [docsMd, setDocsMd] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${id}`);
      if (!res.ok) {
        setProject(null);
        return;
      }
      const data = await res.json();
      setProject(data.project);
      setTasks(data.tasks || []);
      setMilestones(data.milestones || []);
      setResources(data.resources || []);
      setUpdates(data.updates || []);
      setDocsMd(data.project?.documentation_md || '');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [id]);

  async function patchProject(payload: Record<string, unknown>) {
    await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await load();
  }

  if (loading) return <div className="text-[14px] text-[#5f6368]">Loading project workspace...</div>;
  if (!project) return <div className="mt-panel">Project not found.</div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/projects" className="text-[12px] text-[#5f6368] hover:underline">
            Back to Projects
          </Link>
          <h1 className="text-[24px] font-semibold tracking-tight mt-1">{project.name}</h1>
          <p className="text-[14px] text-[#5f6368]">
            {project.category} · Progress {project.progress_percentage}%
            {project.github_repo_url ? ` · ${project.github_repo_url}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={project.status}
            onChange={(e) => patchProject({ status: e.target.value as ProjectStatus })}
            aria-label="Update project status"
            className="mt-input w-auto h-9 min-h-0"
          >
            {Object.entries(PROJECT_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={async () => {
              await fetch(`/api/projects/${id}`, { method: 'DELETE' });
              router.push('/projects');
            }}
            className="mt-btn text-[#c4242a]"
          >
            Delete
          </button>
        </div>
      </div>

      <div className="flex gap-6 border-b border-[#e6e6e6] text-[14px] overflow-x-auto">
        {(['overview', 'tasks', 'milestones', 'resources', 'activity'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`pb-2.5 capitalize border-b-2 ${
              tab === t ? 'border-[#141414] text-[#0a0a0a] font-medium' : 'border-transparent text-[#5f6368]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid gap-4 lg:grid-cols-12 items-start">
          <section className="lg:col-span-7 mt-panel space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold">Project documentation & objectives</h2>
              <VoiceInputButton
                compact
                onTranscript={(spoken) => setDocsMd((prev) => (prev ? `${prev}\n${spoken}` : spoken))}
              />
            </div>
            <p className="text-[13px] text-[#5f6368]">{project.description || 'No description added yet.'}</p>
            <textarea
              rows={8}
              value={docsMd}
              onChange={(e) => setDocsMd(e.target.value)}
              placeholder="Architecture notes, setup steps, API contracts..."
              className="mt-input font-mono text-[13px]"
            />
            <button type="button" onClick={() => patchProject({ documentation_md: docsMd })} className="mt-btn primary">
              Save documentation
            </button>
          </section>
          <section className="lg:col-span-5 mt-panel space-y-3">
            <h2 className="text-[16px] font-semibold">Summary</h2>
            <dl className="divide-y divide-[#f0f0f0] text-[13px]">
              <div className="py-2 flex justify-between">
                <dt className="text-[#5f6368]">Progress</dt>
                <dd className="font-medium num">{project.progress_percentage}%</dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#5f6368]">Tasks</dt>
                <dd className="font-medium num">{tasks.length}</dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#5f6368]">Milestones</dt>
                <dd className="font-medium num">{milestones.length}</dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#5f6368]">Tech stack</dt>
                <dd className="font-medium">{project.tech_stack.join(', ') || '—'}</dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {tab === 'tasks' && (
        <section className="mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Project tasks</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!taskTitle.trim()) return;
              await patchProject({ action: 'add_task', title: taskTitle });
              setTaskTitle('');
            }}
            className="flex gap-2"
          >
            <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Add project deliverable..." className="mt-input max-w-md" />
            <button type="submit" className="mt-btn primary">Add task</button>
          </form>
          <ul className="divide-y divide-[#f0f0f0]">
            {tasks.map((t) => (
              <li key={t.id} className="py-2.5 flex items-center justify-between text-[13px]">
                <span className={t.status === 'done' ? 'line-through text-[#6b6b6b]' : 'font-medium'}>{t.title}</span>
                <select
                  value={t.status}
                  onChange={(e) => patchProject({ action: 'update_task_status', taskId: t.id, status: e.target.value })}
                  className="h-8 rounded border border-[#d4d4d4] px-2 text-[12px]"
                >
                  <option value="todo">Todo</option>
                  <option value="in_progress">In Progress</option>
                  <option value="review">Review</option>
                  <option value="done">Done</option>
                </select>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'milestones' && (
        <section className="mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Milestones</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!milestoneTitle.trim()) return;
              await patchProject({ action: 'add_milestone', title: milestoneTitle });
              setMilestoneTitle('');
            }}
            className="flex gap-2"
          >
            <input value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} placeholder="Beta release v1.0..." className="mt-input max-w-md" />
            <button type="submit" className="mt-btn primary">Add milestone</button>
          </form>
          <ul className="divide-y divide-[#f0f0f0]">
            {milestones.map((m) => (
              <li key={m.id} className="py-2.5 flex items-center gap-3 text-[13px]">
                <input
                  type="checkbox"
                  checked={m.is_completed}
                  onChange={() => patchProject({ action: 'toggle_milestone', milestoneId: m.id })}
                  className="h-4 w-4 accent-[#141414]"
                />
                <span className={m.is_completed ? 'line-through text-[#6b6b6b]' : 'font-medium'}>{m.title}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'resources' && (
        <section className="mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Resources</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!resourceTitle.trim()) return;
              await patchProject({ action: 'add_resource', title: resourceTitle, url: resourceUrl || null });
              setResourceTitle('');
              setResourceUrl('');
            }}
            className="flex flex-wrap gap-2"
          >
            <input value={resourceTitle} onChange={(e) => setResourceTitle(e.target.value)} placeholder="Resource label" className="mt-input max-w-xs" />
            <input value={resourceUrl} onChange={(e) => setResourceUrl(e.target.value)} placeholder="https://..." className="mt-input max-w-sm" />
            <button type="submit" className="mt-btn primary">Add resource</button>
          </form>
          <ul className="divide-y divide-[#f0f0f0] text-[13px]">
            {resources.map((r) => (
              <li key={r.id} className="py-2 flex justify-between gap-2">
                <span className="font-medium">{r.title}</span>
                {r.url && <span className="text-[#1d5fbf] truncate">{r.url}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'activity' && (
        <section className="mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Project activity log</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!updateTitle.trim()) return;
              await patchProject({ action: 'add_update', title: updateTitle });
              setUpdateTitle('');
            }}
            className="flex gap-2"
          >
            <input value={updateTitle} onChange={(e) => setUpdateTitle(e.target.value)} placeholder="Log deployment or milestone update..." className="mt-input max-w-md" />
            <button type="submit" className="mt-btn primary">Post update</button>
          </form>
          <ul className="divide-y divide-[#f0f0f0] text-[13px]">
            {updates.map((u) => (
              <li key={u.id} className="py-2 flex justify-between gap-2">
                <span>
                  <span className="font-medium">{u.title}</span>{' '}
                  <span className="mt-pill ml-1">{u.source}</span>
                </span>
                <span className="text-[#6b6b6b] num">{formatInUserTimezone(u.occurred_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
