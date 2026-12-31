'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { formatInUserTimezone, getUserDateKey } from '@mytrack/business-logic';
import type { CalendarEvent, Reminder, Routine, Task, TaskPriority } from '@mytrack/types';
import { VoiceInputButton } from '@/components/VoiceInputButton';

const HOURS = Array.from({ length: 14 }, (_, i) => i + 7); // 07:00 to 20:00

export default function PlannerPage() {
  const [tab, setTab] = useState<'daily' | 'weekly' | 'monthly' | 'routines' | 'reminders'>('daily');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);

  // Task form
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState('General');
  const [dueAt, setDueAt] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('45');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceRule, setRecurrenceRule] = useState('daily');
  const [dependsOnId, setDependsOnId] = useState('');
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  // Routine & Event & Reminder forms
  const [routineTitle, setRoutineTitle] = useState('');
  const [routineTod, setRoutineTod] = useState<'morning' | 'afternoon' | 'evening'>('morning');
  const [eventTitle, setEventTitle] = useState('');
  const [eventStart, setEventStart] = useState('');
  const [eventEnd, setEventEnd] = useState('');
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderAt, setReminderAt] = useState('');

  // Rule-based Daily Schedule & ICS
  const [scheduleBlocksText, setScheduleBlocksText] = useState<string | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [icsFeedback, setIcsFeedback] = useState<string | null>(null);
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);

  async function refreshAll() {
    setLoading(true);
    try {
      const [tRes, cRes, rRes, remRes] = await Promise.all([
        fetch('/api/tasks'),
        fetch('/api/calendar'),
        fetch('/api/routines'),
        fetch('/api/reminders'),
      ]);
      if (tRes.ok) setTasks(((await tRes.json()) as { tasks: Task[] }).tasks || []);
      if (cRes.ok) setEvents(((await cRes.json()) as { events: CalendarEvent[] }).events || []);
      if (rRes.ok) setRoutines(((await rRes.json()) as { routines: Routine[] }).routines || []);
      if (remRes.ok) setReminders(((await remRes.json()) as { reminders: Reminder[] }).reminders || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshAll();
  }, []);

  async function submitTask(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      priority,
      category,
      due_at: dueAt ? new Date(dueAt).toISOString() : null,
      estimated_minutes: estimatedMinutes ? Number(estimatedMinutes) : null,
      is_recurring: isRecurring,
      recurrence_rule: isRecurring ? recurrenceRule : null,
      depends_on_task_id: dependsOnId || null,
    };

    if (editingTask) {
      await fetch(`/api/tasks/${editingTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setEditingTask(null);
    } else {
      await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }

    setTitle('');
    setDueAt('');
    setDependsOnId('');
    await refreshAll();
  }

  async function toggleComplete(task: Task) {
    if (task.depends_on_task_id && task.status !== 'completed') {
      const dep = tasks.find((t) => t.id === task.depends_on_task_id);
      if (dep && dep.status !== 'completed') {
        alert(`Complete prerequisite task "${dep.title}" first.`);
        return;
      }
    }
    const nextStatus = task.status === 'completed' ? 'todo' : 'completed';
    await fetch(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus, progress_percentage: nextStatus === 'completed' ? 100 : 0 }),
    });
    await refreshAll();
  }

  async function deleteTask(id: string) {
    await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
    await refreshAll();
  }

  async function assignTimeBlock(taskId: string, hour: number) {
    const start = new Date(`${selectedDate}T${String(hour).padStart(2, '0')}:00:00+05:30`);
    const end = new Date(start.getTime() + 60 * 60000);
    await fetch(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        time_block_start: start.toISOString(),
        time_block_end: end.toISOString(),
      }),
    });
    setDragTaskId(null);
    await refreshAll();
  }

  async function buildDailySchedule() {
    setScheduleLoading(true);
    try {
      const res = await fetch(`/api/automations/run?mode=daily_plan&date=${encodeURIComponent(selectedDate)}`);
      if (res.ok) {
        const data = (await res.json()) as {
          dateKey: string;
          timezone: string;
          blocks: Array<{ startTime: string; endTime: string; title: string; reason: string }>;
        };
        if (!data.blocks || data.blocks.length === 0) {
          setScheduleBlocksText('No open tasks available to schedule. Add tasks with priority and estimates above.');
        } else {
          const lines = data.blocks.map((b) => `- ${b.startTime.slice(11)}–${b.endTime.slice(11)}: ${b.title} (${b.reason})`);
          setScheduleBlocksText(`Rule-based schedule (${data.dateKey}, ${data.timezone}):\n${lines.join('\n')}`);
        }
      }
    } finally {
      setScheduleLoading(false);
    }
  }

  async function importIcsFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const icsContent = await file.text();
    const res = await fetch('/api/calendar/ics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ icsContent }),
    });
    if (res.ok) {
      const data = (await res.json()) as { created: number; skipped: number };
      setIcsFeedback(`Imported ${data.created} calendar event(s) (${data.skipped} skipped).`);
      await refreshAll();
    }
  }

  async function addRoutine(e: React.FormEvent) {
    e.preventDefault();
    if (!routineTitle.trim()) return;
    await fetch('/api/routines', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: routineTitle.trim(),
        time_of_day: routineTod,
        items: [{ title: 'Core execution block', duration_minutes: 30 }],
      }),
    });
    setRoutineTitle('');
    await refreshAll();
  }

  async function addEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!eventTitle.trim() || !eventStart || !eventEnd) return;
    await fetch('/api/calendar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: eventTitle.trim(),
        start_at: new Date(eventStart).toISOString(),
        end_at: new Date(eventEnd).toISOString(),
      }),
    });
    setEventTitle('');
    await refreshAll();
  }

  async function addReminder(e: React.FormEvent) {
    e.preventDefault();
    if (!reminderTitle.trim() || !reminderAt) return;
    await fetch('/api/reminders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: reminderTitle.trim(),
        remind_at: new Date(reminderAt).toISOString(),
      }),
    });
    setReminderTitle('');
    await refreshAll();
  }

  const weekDates = useMemo(() => {
    const base = new Date(`${selectedDate}T00:00:00`);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base.getTime() + i * 86400000);
      return d.toISOString().slice(0, 10);
    });
  }, [selectedDate]);

  const monthDays = useMemo(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    const daysInMonth = new Date(y || 2026, m || 1, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) => `${y}-${String(m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`);
  }, [selectedDate]);

  const priorityPillClass = (p: TaskPriority) =>
    p === 'critical' ? 'neg' : p === 'high' ? 'warn' : p === 'medium' ? 'accent' : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Daily Planner</h1>
          <p className="text-[14px] text-[#5f6368]">
            Tasks, priorities, dependencies, recurring schedules, and drag-and-drop time blocking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Selected date"
            className="mt-input w-auto h-9 min-h-0"
          />
          <label className="mt-btn cursor-pointer">
            <span>Import .ics</span>
            <input type="file" accept=".ics" onChange={importIcsFile} className="sr-only" />
          </label>
          <a href="/api/calendar/ics" className="mt-btn">
            Export .ics
          </a>
          <button type="button" onClick={buildDailySchedule} disabled={scheduleLoading} className="mt-btn primary">
            {scheduleLoading ? 'Scheduling...' : 'Auto-Schedule Day'}
          </button>
        </div>
      </div>

      {icsFeedback && (
        <div className="rounded-md border border-[#e6e6e6] bg-white px-4 py-2 text-[13px] text-[#0a0a0a]">
          {icsFeedback}
        </div>
      )}

      {/* View tabs */}
      <div className="flex gap-6 border-b border-[#e6e6e6] text-[14px] overflow-x-auto">
        {(['daily', 'weekly', 'monthly', 'routines', 'reminders'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`pb-2.5 capitalize border-b-2 transition-colors ${
              tab === t ? 'border-[#141414] text-[#0a0a0a] font-medium' : 'border-transparent text-[#5f6368]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {scheduleBlocksText && (
        <div className="mt-panel bg-[#ffffff] border-[#1d5fbf]/40 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[14px] font-semibold text-[#1d5fbf]">Rule-Based Daily Schedule</span>
            <button type="button" onClick={() => setScheduleBlocksText(null)} className="text-[12px] text-[#5f6368]">
              Dismiss
            </button>
          </div>
          <pre className="whitespace-pre-wrap text-[13px] font-sans text-[#0a0a0a] leading-relaxed">{scheduleBlocksText}</pre>
        </div>
      )}

      {/* Task Creation Form */}
      <form onSubmit={submitTask} className="mt-panel grid gap-3 sm:grid-cols-12 items-end">
        <div className="sm:col-span-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="task-title">
              {editingTask ? 'Edit task' : 'New task'}
            </label>
            <VoiceInputButton
              compact
              onTranscript={(spoken) => setTitle((prev) => (prev ? `${prev} ${spoken}` : spoken))}
            />
          </div>
          <input
            id="task-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Finish architecture diagram, submit round 1..."
            required
            className="mt-input"
          />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="task-prio">Priority</label>
          <select id="task-prio" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)} className="mt-input">
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="task-cat">Category</label>
          <input id="task-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="mt-input" />
        </div>
        <div className="sm:col-span-2 space-y-1">
          <label className="text-[12px] font-medium text-[#5f6368]" htmlFor="task-due">Due date</label>
          <input id="task-due" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="mt-input" />
        </div>
        <div className="sm:col-span-2 flex gap-2">
          <button type="submit" className="mt-btn primary w-full">
            {editingTask ? 'Save' : 'Add task'}
          </button>
          {editingTask && (
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setTitle('');
              }}
              className="mt-btn"
            >
              Cancel
            </button>
          )}
        </div>
        <div className="sm:col-span-12 flex flex-wrap items-center gap-4 pt-1 text-[13px] text-[#5f6368]">
          <label className="flex items-center gap-2">
            <span>Est. mins:</span>
            <input
              type="number"
              min={5}
              max={480}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(e.target.value)}
              className="h-8 w-20 rounded border border-[#d4d4d4] px-2 text-[#0a0a0a] num"
            />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={isRecurring} onChange={(e) => setIsRecurring(e.target.checked)} />
            <span>Recurring</span>
          </label>
          {isRecurring && (
            <select value={recurrenceRule} onChange={(e) => setRecurrenceRule(e.target.value)} className="h-8 rounded border border-[#d4d4d4] px-2 text-[#0a0a0a]">
              <option value="daily">Daily</option>
              <option value="weekdays">Weekdays</option>
              <option value="weekly">Weekly</option>
            </select>
          )}
          <label className="flex items-center gap-2">
            <span>Depends on:</span>
            <select value={dependsOnId} onChange={(e) => setDependsOnId(e.target.value)} className="h-8 rounded border border-[#d4d4d4] px-2 text-[#0a0a0a] max-w-xs">
              <option value="">None</option>
              {tasks.filter((t) => t.id !== editingTask?.id).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>
        </div>
      </form>

      {tab === 'daily' && (
        <div className="grid gap-4 lg:grid-cols-12 items-start">
          {/* Task list (draggable) */}
          <section className="lg:col-span-7 mt-panel space-y-3">
            <header className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">Tasks ({tasks.length})</h2>
              <span className="text-[12px] text-[#6b6b6b]">Drag any task onto a time block</span>
            </header>

            {loading ? (
              <div className="text-[13px] text-[#5f6368]">Loading tasks...</div>
            ) : tasks.length === 0 ? (
              <div className="rounded-md border border-dashed border-[#d4d4d4] p-6 text-center text-[13px] text-[#5f6368]">
                No tasks created yet. Add one above to organize your day.
              </div>
            ) : (
              <ul className="divide-y divide-[#f0f0f0]">
                {tasks.map((t) => {
                  const blocker = t.depends_on_task_id ? tasks.find((x) => x.id === t.depends_on_task_id) : null;
                  return (
                    <li
                      key={t.id}
                      draggable
                      onDragStart={() => setDragTaskId(t.id)}
                      className="py-3 flex items-start justify-between gap-3 cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={t.status === 'completed'}
                          onChange={() => toggleComplete(t)}
                          aria-label={`Mark ${t.title} completed`}
                          className="mt-1 h-4 w-4 accent-[#141414]"
                        />
                        <div className="min-w-0">
                          <div className={`text-[14px] font-medium ${t.status === 'completed' ? 'line-through text-[#6b6b6b]' : ''}`}>
                            {t.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[12px] text-[#5f6368]">
                            <span className={`mt-pill ${priorityPillClass(t.priority)}`}>{t.priority}</span>
                            <span>{t.category}</span>
                            {t.due_at && <span className="num">Due {formatInUserTimezone(t.due_at)}</span>}
                            {t.is_recurring && <span className="mt-pill">Recurring: {t.recurrence_rule}</span>}
                            {blocker && (
                              <span className="text-[#92400e]">
                                Blocked by: {blocker.title} ({blocker.status})
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTask(t);
                            setTitle(t.title);
                            setPriority(t.priority);
                            setCategory(t.category);
                          }}
                          className="mt-btn h-7 px-2 text-[12px]"
                        >
                          Edit
                        </button>
                        <button type="button" onClick={() => deleteTask(t.id)} className="mt-btn h-7 px-2 text-[12px] text-[#c4242a]">
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Time Blocking Schedule */}
          <section className="lg:col-span-5 mt-panel space-y-3">
            <header className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">Time blocks · {selectedDate}</h2>
              <span className="text-[12px] text-[#6b6b6b]">Drop target</span>
            </header>

            <div className="divide-y divide-[#f0f0f0] border border-[#e6e6e6] rounded-md">
              {HOURS.map((hour) => {
                const label = `${String(hour).padStart(2, '0')}:00`;
                const slotTasks = tasks.filter(
                  (t) =>
                    t.time_block_start &&
                    getUserDateKey(t.time_block_start) === selectedDate &&
                    new Date(t.time_block_start).getHours() === hour
                );
                const slotEvents = events.filter(
                  (ev) => getUserDateKey(ev.start_at) === selectedDate && new Date(ev.start_at).getHours() === hour
                );

                return (
                  <div
                    key={hour}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => dragTaskId && assignTimeBlock(dragTaskId, hour)}
                    className="flex items-stretch min-h-[42px] px-3 py-1.5 hover:bg-[#f8f8f8]"
                  >
                    <span className="w-14 shrink-0 text-[12px] text-[#6b6b6b] num pt-0.5">{label}</span>
                    <div className="flex-1 space-y-1">
                      {slotTasks.map((st) => (
                        <div key={st.id} className="rounded bg-[#e8f0fe] text-[#164894] px-2 py-1 text-[12px] font-medium">
                          {st.title}
                        </div>
                      ))}
                      {slotEvents.map((ev) => (
                        <div key={ev.id} className="rounded bg-[#eeeeee] text-[#0a0a0a] px-2 py-1 text-[12px]">
                          Event: {ev.title}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <form onSubmit={addEvent} className="pt-2 border-t border-[#f0f0f0] space-y-2">
              <div className="text-[13px] font-medium">Add calendar block</div>
              <input
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Team sync, mentor check-in..."
                className="mt-input"
              />
              <div className="grid grid-cols-2 gap-2">
                <input type="datetime-local" value={eventStart} onChange={(e) => setEventStart(e.target.value)} className="mt-input" />
                <input type="datetime-local" value={eventEnd} onChange={(e) => setEventEnd(e.target.value)} className="mt-input" />
              </div>
              <button type="submit" className="mt-btn w-full">Schedule event</button>
            </form>
          </section>
        </div>
      )}

      {tab === 'weekly' && (
        <section className="mt-panel">
          <h2 className="text-[16px] font-semibold mb-3">Weekly calendar</h2>
          <div className="grid gap-3 md:grid-cols-7">
            {weekDates.map((d) => {
              const dayTasks = tasks.filter((t) => t.due_at && getUserDateKey(t.due_at) === d);
              const dayEvents = events.filter((e) => getUserDateKey(e.start_at) === d);
              return (
                <div key={d} className="rounded-md border border-[#e6e6e6] p-2.5 min-h-[140px] space-y-2">
                  <div className="text-[12px] font-semibold num border-b border-[#f0f0f0] pb-1">{d}</div>
                  {dayTasks.map((t) => (
                    <div key={t.id} className="rounded bg-[#f8f8f8] border border-[#e6e6e6] px-2 py-1 text-[12px] truncate">
                      {t.title}
                    </div>
                  ))}
                  {dayEvents.map((ev) => (
                    <div key={ev.id} className="rounded bg-[#e8f0fe] px-2 py-1 text-[12px] text-[#164894] truncate">
                      {ev.title}
                    </div>
                  ))}
                  {dayTasks.length === 0 && dayEvents.length === 0 && (
                    <div className="text-[11px] text-[#6b6b6b]">Open day</div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'monthly' && (
        <section className="mt-panel">
          <h2 className="text-[16px] font-semibold mb-3">Monthly overview · {selectedDate.slice(0, 7)}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 md:grid-cols-7 gap-2">
            {monthDays.map((d) => {
              const count =
                tasks.filter((t) => t.due_at && getUserDateKey(t.due_at) === d).length +
                events.filter((e) => getUserDateKey(e.start_at) === d).length;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setSelectedDate(d);
                    setTab('daily');
                  }}
                  className="rounded-md border border-[#e6e6e6] p-2 text-left hover:bg-[#f8f8f8]"
                >
                  <div className="text-[12px] font-medium num">{d.slice(8)}</div>
                  <div className="text-[11px] text-[#5f6368] num mt-1">
                    {count > 0 ? `${count} item${count === 1 ? '' : 's'}` : '—'}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {tab === 'routines' && (
        <section className="mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Daily routines</h2>
          <form onSubmit={addRoutine} className="flex flex-wrap gap-2">
            <input
              value={routineTitle}
              onChange={(e) => setRoutineTitle(e.target.value)}
              placeholder="Morning deep work & hydration"
              className="mt-input max-w-sm"
            />
            <select value={routineTod} onChange={(e) => setRoutineTod(e.target.value as 'morning' | 'afternoon' | 'evening')} className="mt-input w-auto">
              <option value="morning">Morning</option>
              <option value="afternoon">Afternoon</option>
              <option value="evening">Evening</option>
            </select>
            <button type="submit" className="mt-btn primary">Create routine</button>
          </form>
          {routines.length === 0 ? (
            <p className="text-[13px] text-[#5f6368]">No routines defined yet.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {routines.map((r) => (
                <div key={r.id} className="rounded-md border border-[#e6e6e6] p-3 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-[14px]">{r.title}</div>
                    <div className="text-[12px] text-[#5f6368] capitalize">{r.time_of_day}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/routines?id=${r.id}`, { method: 'DELETE' });
                      await refreshAll();
                    }}
                    className="mt-btn h-8 text-[12px] text-[#c4242a]"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'reminders' && (
        <section className="mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Reminders</h2>
          <form onSubmit={addReminder} className="flex flex-wrap gap-2">
            <input
              value={reminderTitle}
              onChange={(e) => setReminderTitle(e.target.value)}
              placeholder="Submit hackathon video demo"
              className="mt-input max-w-sm"
            />
            <input type="datetime-local" value={reminderAt} onChange={(e) => setReminderAt(e.target.value)} className="mt-input w-auto" />
            <button type="submit" className="mt-btn primary">Add reminder</button>
          </form>
          <ul className="divide-y divide-[#f0f0f0]">
            {reminders.map((rem) => (
              <li key={rem.id} className="py-2.5 flex items-center justify-between gap-3 text-[13px]">
                <div>
                  <div className="font-medium">{rem.title}</div>
                  <div className="text-[12px] text-[#5f6368] num">{formatInUserTimezone(rem.remind_at)}</div>
                </div>
                <span className="mt-pill">{rem.status}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
