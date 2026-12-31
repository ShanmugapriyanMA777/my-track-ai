'use client';

import React, { useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { useSpeechToText } from '@/lib/use-speech-to-text';

export interface VoiceInputButtonProps {
  onTranscript: (spokenText: string) => void;
  label?: string;
  compact?: boolean;
  className?: string;
}

export function VoiceInputButton({
  onTranscript,
  label = 'Dictate',
  compact = false,
  className = '',
}: VoiceInputButtonProps) {
  const [lang] = useState('en-IN');
  const speech = useSpeechToText({
    lang,
    continuous: false,
    onFinalTranscript: (text) => onTranscript(text),
  });

  return (
    <div className={`inline-flex flex-col items-start gap-1 ${className}`}>
      <button
        type="button"
        onClick={speech.toggle}
        aria-label={speech.isListening ? 'Stop voice dictation' : `Start voice dictation (${label})`}
        title={
          !speech.isSupported
            ? 'Voice dictation is available in Chrome, Edge, and Safari on localhost/HTTPS'
            : speech.isListening
              ? 'Stop voice input'
              : 'Speak to type (browser Web Speech API)'
        }
        className={`mt-btn ${compact ? 'h-8 px-2.5 text-[12px]' : 'h-9 px-3 text-[13px]'} ${
          speech.isListening ? 'border-[#c4242a] text-[#c4242a] bg-[#ffedea]' : ''
        }`}
      >
        {speech.isListening ? (
          <>
            <Square className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
            <span>Stop listening</span>
          </>
        ) : (
          <>
            <Mic className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
            {!compact && <span>{label}</span>}
          </>
        )}
      </button>
      {speech.interimTranscript && (
        <span className="text-[11px] text-[#5f6368] max-w-[220px] truncate">
          Hearing: {speech.interimTranscript}
        </span>
      )}
      {speech.error && (
        <span className="text-[11px] text-[#831c1e] max-w-[240px]">{speech.error}</span>
      )}
    </div>
  );
}
