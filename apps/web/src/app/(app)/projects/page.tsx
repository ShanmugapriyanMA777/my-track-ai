'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { PROJECT_STATUS_LABELS } from '@mytrack/ui';
import type { Project, ProjectStatus } from '@mytrack/types';

const STATUS_LIST = Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[];

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Engineering');
  const [status, setStatus] = useState<ProjectStatus>('planning');
  const [stack, setStack] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [description, setDescription] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/projects');
      if (res.ok) setProjects(((await res.json()) as { projects: Project[] }).projects || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        category: category.trim() || 'Engineering',
        status,
        description: description || null,
        tech_stack: stack
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        github_repo_url: githubUrl || null,
      }),
    });
    setName('');
    setStack('');
    setGithubUrl('');
    setDescription('');
    await load();
  }

  const visible = filter === 'all' ? projects : projects.filter((p) => p.status === filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Projects</h1>
          <p className="text-[14px] text-[#5f6368]">
            Manage objectives, tasks, milestones, technical stack, repositories, and activity feeds.
          </p>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter projects by status"
          className="mt-input w-auto h-9 min-h-0"
        >
          <option value="all">All projects ({projects.length})</option>
          {STATUS_LIST.map((s) => (
            <option key={s} value={s}>
              {PROJECT_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      <form onSubmit={createProject} className="mt-panel grid gap-3 sm:grid-cols-12 items-end">
        <div className="sm:col-span-3 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="proj-name">Project name</label>
          <input id="proj-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="MyTrack Edge Engine" className="mt-input" />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="proj-cat">Category</label>
          <input id="proj-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="mt-input" />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="proj-status">Status</label>
          <select id="proj-status" value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)} className="mt-input">
            {STATUS_LIST.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-3 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="proj-stack">Tech stack (comma-separated)</label>
          <input id="proj-stack" value={stack} onChange={(e) => setStack(e.target.value)} placeholder="Next.js, TypeScript, Supabase" className="mt-input" />
        </div>
        <div className="sm:col-span-2">
          <button type="submit" className="mt-btn primary w-full">Create project</button>
        </div>
        <div className="sm:col-span-6 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="proj-desc">Description (optional)</label>
          <input id="proj-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Objectives and key deliverables" className="mt-input" />
        </div>
        <div className="sm:col-span-6 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="proj-gh">GitHub repository URL (optional)</label>
          <input id="proj-gh" type="url" value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/org/repo" className="mt-input" />
        </div>
      </form>

      {loading ? (
        <div className="text-[13px] text-[#5f6368]">Loading projects...</div>
      ) : visible.length === 0 ? (
        <div className="mt-panel text-center py-8 text-[13px] text-[#5f6368]">
          No projects created yet. Add your first project above to open its workspace.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`} className="mt-panel flex flex-col justify-between gap-4 hover:border-[#141414] transition-colors">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-[16px] font-semibold leading-snug">{p.name}</div>
                  <span className="mt-pill accent">{PROJECT_STATUS_LABELS[p.status] || p.status}</span>
                </div>
                <p className="text-[13px] text-[#5f6368] line-clamp-2">{p.description || `${p.category} workspace`}</p>
                {p.tech_stack.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {p.tech_stack.slice(0, 4).map((tech) => (
                      <span key={tech} className="mt-pill">{tech}</span>
                    ))}
                  </div>
                )}
              </div>
              <div className="space-y-1.5 pt-2 border-t border-[#f0f0f0]">
                <div className="flex justify-between text-[12px] text-[#5f6368] num">
                  <span>Progress</span>
                  <span className="font-medium text-[#0a0a0a]">{p.progress_percentage}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#f0f0f0]">
                  <div className="h-full rounded-full bg-[#1d5fbf]" style={{ width: `${p.progress_percentage}%` }} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
