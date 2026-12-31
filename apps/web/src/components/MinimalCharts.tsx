'use client';

import React from 'react';

function niceTicks(maxVal: number, steps = 4): number[] {
  const safeMax = maxVal <= 0 ? 4 : maxVal;
  const raw = safeMax / steps;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
  const hi = Math.ceil(safeMax / step) * step;
  const top = hi <= safeMax ? hi + step : hi;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step * 0.01; v += step) {
    ticks.push(Number(v.toFixed(2)));
  }
  return ticks;
}

export function MinimalLineChart({
  labels,
  values,
  unit = '',
  height = 180,
  ariaLabel,
  accentColor = '#1d5fbf',
}: {
  labels: string[];
  values: number[];
  unit?: string;
  height?: number;
  ariaLabel: string;
  accentColor?: string;
}) {
  if (labels.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center rounded border border-dashed border-[#d4d4d4] text-[13px] text-[#5f6368]">
        No time-series records in this period yet.
      </div>
    );
  }

  const width = 560;
  const padL = 40;
  const padR = 12;
  const padT = 12;
  const padB = 26;
  const maxVal = Math.max(0, ...values);
  const ticks = niceTicks(maxVal, 4);
  const yMax = ticks[ticks.length - 1] || 4;

  const xAt = (i: number) =>
    labels.length === 1 ? padL + (width - padL - padR) / 2 : padL + (i * (width - padL - padR)) / (labels.length - 1);
  const yAt = (v: number) => padT + (height - padT - padB) * (1 - v / yMax);

  const pathD = values
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`)
    .join(' ');

  const xStep = Math.max(1, Math.ceil(labels.length / 6));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto overflow-visible num"
      role="img"
      aria-label={ariaLabel}
    >
      {ticks.map((t) => {
        const yy = yAt(t);
        return (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={yy} y2={yy} stroke="#e8e8e8" strokeWidth={1} />
            <text x={padL - 8} y={yy + 4} textAnchor="end" fontSize={11} fill="#6b6b6b">
              {t}
              {unit}
            </text>
          </g>
        );
      })}
      <path d={pathD} fill="none" stroke={accentColor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {labels.map((lab, i) => {
        if (i % xStep !== 0 && i !== labels.length - 1) return null;
        return (
          <text
            key={`${lab}-${i}`}
            x={xAt(i)}
            y={height - 6}
            textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}
            fontSize={11}
            fill="#6b6b6b"
          >
            {lab}
          </text>
        );
      })}
    </svg>
  );
}

export function MinimalBarChart({
  labels,
  values,
  unit = '',
  height = 180,
  ariaLabel,
  highlightLast = true,
}: {
  labels: string[];
  values: number[];
  unit?: string;
  height?: number;
  ariaLabel: string;
  highlightLast?: boolean;
}) {
  if (labels.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center rounded border border-dashed border-[#d4d4d4] text-[13px] text-[#5f6368]">
        No data recorded for this period.
      </div>
    );
  }

  const width = 560;
  const padL = 40;
  const padR = 12;
  const padT = 12;
  const padB = 26;
  const maxVal = Math.max(0, ...values);
  const ticks = niceTicks(maxVal, 4);
  const yMax = ticks[ticks.length - 1] || 4;
  const band = (width - padL - padR) / values.length;
  const barW = Math.max(6, band * 0.56);
  const yAt = (v: number) => padT + (height - padT - padB) * (1 - v / yMax);
  const xStep = Math.max(1, Math.ceil(labels.length / 6));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible num" role="img" aria-label={ariaLabel}>
      {ticks.map((t) => {
        const yy = yAt(t);
        return (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={yy} y2={yy} stroke="#e8e8e8" strokeWidth={1} />
            <text x={padL - 8} y={yy + 4} textAnchor="end" fontSize={11} fill="#6b6b6b">
              {t}
              {unit}
            </text>
          </g>
        );
      })}
      {values.map((v, i) => {
        const cx = padL + band * i + band / 2;
        const barH = Math.max(0, yAt(0) - yAt(v));
        const fill = highlightLast && i === values.length - 1 ? '#1d5fbf' : '#141414';
        return (
          <g key={`${labels[i]}-${i}`}>
            <rect x={cx - barW / 2} y={yAt(v)} width={barW} height={barH} fill={fill}>
              <title>{`${labels[i]}: ${v}${unit}`}</title>
            </rect>
            {(i % xStep === 0 || i === labels.length - 1) && (
              <text x={cx} y={height - 6} textAnchor="middle" fontSize={11} fill="#6b6b6b">
                {labels[i]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function BudgetPlanRow({
  label,
  spent,
  limit,
  formatValue,
}: {
  label: string;
  spent: number;
  limit: number | null;
  formatValue: (n: number) => string;
}) {
  const safeLimit = limit ?? Math.max(spent, 1);
  const ratio = Math.min(1, spent / safeLimit);
  const over = limit !== null && spent > limit;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-medium text-[#0a0a0a]">{label}</span>
        <span className="num">
          <span className="font-medium">{formatValue(spent)}</span>{' '}
          <span className="text-[#5f6368]">
            {limit !== null ? `of ${formatValue(limit)}` : '(no monthly limit set)'}
          </span>
          {over && (
            <span className="ml-2 text-[#c4242a] font-medium">
              {formatValue(spent - limit!)} over
            </span>
          )}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-[#f0f0f0] overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{
            width: `${Math.round(ratio * 100)}%`,
            backgroundColor: over ? '#c4242a' : '#1d5fbf',
          }}
        />
      </div>
    </div>
  );
}
