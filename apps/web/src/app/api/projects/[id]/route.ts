import { NextRequest, NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/api-auth';
import { isValidUuid, parseBoundedJson } from '@/lib/security';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!isValidUuid(id)) return NextResponse.json({ error: 'Invalid project identifier' }, { status: 400 });

  const detail = await auth.repo.getProjectDetail(auth.userId, id);
  if (!detail) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  return NextResponse.json(detail);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await params;
    if (!isValidUuid(id)) return NextResponse.json({ error: 'Invalid project identifier' }, { status: 400 });

    const bodyRes = await parseBoundedJson<Record<string, unknown>>(req, 262_144);
    if (!bodyRes.ok) return NextResponse.json({ error: bodyRes.error }, { status: bodyRes.status });
    const body = bodyRes.data;

    if (body.action === 'add_task' && typeof body.title === 'string') {
      const taskId = await auth.repo.addProjectTask(auth.userId, id, body as { title: string; priority?: 'critical' | 'high' | 'medium' | 'low'; assignee_name?: string | null; milestone_id?: string | null; due_date?: string | null });
      if (!taskId) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      return NextResponse.json({ taskId }, { status: 201 });
    }
    if (body.action === 'update_task_status' && typeof body.taskId === 'string' && typeof body.status === 'string') {
      const ok = await auth.repo.updateProjectTaskStatus(auth.userId, id, body.taskId, body.status as 'todo' | 'in_progress' | 'review' | 'done');
      return NextResponse.json({ ok });
    }
    if (body.action === 'add_milestone' && typeof body.title === 'string') {
      const milestoneId = await auth.repo.addProjectMilestone(auth.userId, id, body as { title: string; due_date?: string | null; description?: string | null });
      return NextResponse.json({ milestoneId }, { status: 201 });
    }
    if (body.action === 'toggle_milestone' && typeof body.milestoneId === 'string') {
      const ok = await auth.repo.toggleProjectMilestone(auth.userId, id, body.milestoneId);
      return NextResponse.json({ ok });
    }
    if (body.action === 'add_resource' && typeof body.title === 'string') {
      const resourceId = await auth.repo.addProjectResource(auth.userId, id, body as { title: string; resource_type?: 'link' | 'document' | 'repo' | 'design' | 'dataset'; url?: string | null; notes?: string | null });
      return NextResponse.json({ resourceId }, { status: 201 });
    }
    if (body.action === 'add_update' && typeof body.title === 'string') {
      const updateId = await auth.repo.addProjectUpdate(auth.userId, id, body as { title: string; details?: string | null; source?: 'manual' | 'github' | 'inbox_approval' | 'ai' });
      return NextResponse.json({ updateId }, { status: 201 });
    }

    const project = await auth.repo.updateProject(auth.userId, id, body);
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    return NextResponse.json({ project });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Update failed' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(req);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!isValidUuid(id)) return NextResponse.json({ error: 'Invalid project identifier' }, { status: 400 });

  const ok = await auth.repo.deleteProject(auth.userId, id);
  if (!ok) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
