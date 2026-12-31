'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Mic, Square, X } from 'lucide-react';
import { parseVoiceDictationCommand } from '@mytrack/business-logic';
import { useSpeechToText } from '@/lib/use-speech-to-text';

export interface QuickVoiceCaptureModalProps {
  open: boolean;
  timezone: string;
  onClose: () => void;
}

export function QuickVoiceCaptureModal({ open, timezone, onClose }: QuickVoiceCaptureModalProps) {
  const router = useRouter();
  const [lang, setLang] = useState('en-IN');
  const [transcript, setTranscript] = useState('');
  const [target, setTarget] = useState<'task' | 'reminder' | 'inbox'>('task');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<'critical' | 'high' | 'medium' | 'low'>('medium');
  const [category, setCategory] = useState('General');
  const [dueAtLocal, setDueAtLocal] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const applyParsedTranscript = (fullText: string) => {
    const parsed = parseVoiceDictationCommand(fullText, timezone);
    setTarget(parsed.target);
    setTitle(parsed.title);
    setPriority(parsed.priority);
    setCategory(parsed.category);
    if (parsed.dueAtIso) {
      const d = new Date(parsed.dueAtIso);
      if (!Number.isNaN(d.getTime())) {
        // Convert UTC instant to local YYYY-MM-DDTHH:MM for datetime-local input
        const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        setDueAtLocal(local);
      }
    }
  };

  const speech = useSpeechToText({
    lang,
    continuous: true,
    onFinalTranscript: (chunk) => {
      setTranscript((prev) => {
        const next = prev ? `${prev} ${chunk}` : chunk;
        applyParsedTranscript(next);
        return next;
      });
    },
  });

  const { isListening, stop: stopSpeech } = speech;
  useEffect(() => {
    if (!open && isListening) {
      stopSpeech();
    }
  }, [open, isListening, stopSpeech]);

  if (!open) return null;

  async function saveVoiceCapture(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = (title || transcript).trim();
    if (!cleanTitle) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const dueIso = dueAtLocal ? new Date(dueAtLocal).toISOString() : null;
      if (target === 'task') {
        const res = await fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: cleanTitle,
            description: transcript !== cleanTitle ? transcript : null,
            priority,
            category,
            due_at: dueIso,
          }),
        });
        if (!res.ok) throw new Error('Unable to create task from voice capture.');
        setStatusMsg('Task saved to Planner.');
      } else if (target === 'reminder') {
        const res = await fetch('/api/reminders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: cleanTitle,
            message: transcript,
            remind_at: dueIso || new Date(Date.now() + 3600000).toISOString(),
            channel: 'in_app',
          }),
        });
        if (!res.ok) throw new Error('Unable to schedule reminder.');
        setStatusMsg('Reminder scheduled.');
      } else {
        const res = await fetch('/api/inbox', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider: 'manual_import',
            sender_name: 'Voice Dictation',
            subject: cleanTitle,
            body_text: transcript || cleanTitle,
          }),
        });
        if (!res.ok) throw new Error('Unable to queue voice note in Inbox.');
        setStatusMsg('Queued in Communication Inbox for approval.');
      }

      setTranscript('');
      setTitle('');
      setDueAtLocal('');
      router.refresh();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" role="dialog" aria-modal="true" aria-label="Voice to text capture">
      <div className="w-full max-w-lg mt-panel space-y-4 bg-white" style={{ boxShadow: '0 12px 36px rgba(0,0,0,0.12)' }}>
        <div className="flex items-center justify-between gap-2 border-b border-[#f0f0f0] pb-2.5">
          <div>
            <h2 className="text-[16px] font-semibold">Voice to Text Capture</h2>
            <p className="text-[12px] text-[#5f6368]">
              Speak naturally to transcribe text and prepare a task, reminder, or inbox note for review.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              speech.stop();
              onClose();
            }}
            aria-label="Close voice capture"
            className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-[#e6e6e6] hover:bg-[#f4f5f6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={speech.toggle}
              className={`mt-btn ${speech.isListening ? 'border-[#c4242a] text-[#c4242a] bg-[#ffedea]' : 'primary'}`}
            >
              {speech.isListening ? (
                <>
                  <Square className="h-3.5 w-3.5" />
                  <span>Stop listening</span>
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  <span>Start voice input</span>
                </>
              )}
            </button>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              aria-label="Speech recognition language"
              className="mt-input w-auto h-9 min-h-0 text-[12px]"
            >
              <option value="en-IN">English (India)</option>
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
            </select>
          </div>
          {!speech.isSupported && (
            <span className="text-[12px] text-[#92400e]">
              Browser speech API unavailable; type below instead.
            </span>
          )}
        </div>

        {speech.error && (
          <div className="rounded border border-[#f5c2c7] bg-[#ffedea] px-3 py-2 text-[12px] text-[#831c1e]">
            {speech.error}
          </div>
        )}

        <form onSubmit={saveVoiceCapture} className="space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[12px] text-[#5f6368]">
              <label htmlFor="voice-transcript" className="font-medium">Live transcript (editable)</label>
              {speech.interimTranscript && <span className="text-[#1d5fbf] truncate max-w-[240px]">Hearing: {speech.interimTranscript}</span>}
            </div>
            <textarea
              id="voice-transcript"
              rows={3}
              value={transcript}
              onChange={(e) => {
                setTranscript(e.target.value);
                applyParsedTranscript(e.target.value);
              }}
              placeholder='Try saying: "Remind me tomorrow at 5 pm to submit the Unstop pitch"'
              className="mt-input"
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="vc-target" className="text-[12px] font-medium text-[#5f6368]">Action type</label>
              <select id="vc-target" value={target} onChange={(e) => setTarget(e.target.value as 'task' | 'reminder' | 'inbox')} className="mt-input">
                <option value="task">Create Task</option>
                <option value="reminder">Create Reminder</option>
                <option value="inbox">Queue in Inbox</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="vc-prio" className="text-[12px] font-medium text-[#5f6368]">Priority</label>
              <select id="vc-prio" value={priority} onChange={(e) => setPriority(e.target.value as 'critical' | 'high' | 'medium' | 'low')} className="mt-input">
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="vc-title" className="text-[12px] font-medium text-[#5f6368]">Parsed title</label>
              <input id="vc-title" value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="Title for task or reminder..." className="mt-input" />
            </div>
            <div className="space-y-1">
              <label htmlFor="vc-cat" className="text-[12px] font-medium text-[#5f6368]">Category</label>
              <input id="vc-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="mt-input" />
            </div>
            <div className="space-y-1">
              <label htmlFor="vc-due" className="text-[12px] font-medium text-[#5f6368]">Schedule / deadline</label>
              <input id="vc-due" type="datetime-local" value={dueAtLocal} onChange={(e) => setDueAtLocal(e.target.value)} className="mt-input" />
            </div>
          </div>

          {statusMsg && (
            <div className="rounded border border-[#e6e6e6] bg-[#f8f8f8] px-3 py-2 text-[12px] text-[#0a0a0a]">
              {statusMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="mt-btn">
              Cancel
            </button>
            <button type="submit" disabled={saving || (!title.trim() && !transcript.trim())} className="mt-btn primary">
              {saving ? 'Saving...' : 'Confirm & Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
