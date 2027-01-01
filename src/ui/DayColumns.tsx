// Focus per day as columns on a round time scale, today's column in the one
// data hue. Seven days get weekday names; longer ranges get a date every few
// columns, always ending on today. Given each day's subjects, the columns can
// split into their colours and fold back.

import type { CSSProperties } from 'react';
import type { DayTotal } from '../stats/day';
import type { DayPart } from '../stats/subjects';
import type { Subject } from '../study/subjects';
import { formatDuration } from './format';
import { subjectStyle } from './subjectStyle';
import { useWidth } from './useWidth';

const MIN = 60_000;
const STEPS = [15, 30, 60, 120, 180, 240].map((m) => m * MIN);
const MAX_TICKS = 6;
const MAX_DATE_LABELS = 6;
/** Room one date label needs ("Nov 28", "Today") at 12px, plus air. */
const DATE_LABEL_PX = 60;
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/**
 * The finest round step that keeps the axis to six ticks or fewer, with the
 * top tick above the tallest column (so it never touches the plot's edge).
 */
export function scale(max: number): { step: number; top: number } {
  for (const step of STEPS) {
    const top = (Math.floor(max / step) + 1) * step;
    if (top / step + 1 <= MAX_TICKS) return { step, top };
  }
  const step = STEPS[STEPS.length - 1]!;
  return { step, top: (Math.floor(max / step) + 1) * step };
}

function tickLabel(ms: number): string {
  if (ms === 0) return '0';
  return ms % (60 * MIN) === 0 ? `${ms / (60 * MIN)} h` : formatDuration(ms);
}

export interface ColumnSplit {
  /** Each day's subjects, in step with the totals. */
  parts: DayPart[][];
  subjects: Map<string, Subject>;
  on: boolean;
}

export function DayColumns({ totals, average, label, split }: { totals: DayTotal[]; average?: number; label: string; split?: ColumnSplit }) {
  const max = Math.max(...totals.map((t) => t.focusedMs), average ?? 0);
  const { step, top } = scale(max);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const last = totals.length - 1;
  const byWeekday = totals.length <= 7;
  // At most six date labels, fewer when the chart is too narrow for them.
  const [ref, width] = useWidth<HTMLElement>();
  const fit = width > 0 ? Math.max(2, Math.floor((width - 44) / DATE_LABEL_PX)) : MAX_DATE_LABELS;
  const every = Math.ceil(totals.length / Math.min(MAX_DATE_LABELS, fit));
  const name = (t: DayTotal, i: number) =>
    i === last ? 'Today' : byWeekday ? weekday.format(t.day) : shortDate.format(t.day);
  // Too narrow for "Today" beside yesterday's name: today is the bright one.
  const tight = byWeekday && width > 0 && (width - 44) / totals.length < 36;
  const subjectOf = (part: DayPart) => (part.subjectId ? split?.subjects.get(part.subjectId) : undefined);
  const describe = (t: DayTotal, i: number) => {
    const parts = split?.on ? (split.parts[i] ?? []) : [];
    const detail = parts.map((p) => `${subjectOf(p)?.name ?? 'No subject'} ${formatDuration(p.focusedMs)}`).join(', ');
    return `${name(t, i)}: ${formatDuration(t.focusedMs)}${detail && ` (${detail})`}`;
  };

  return (
    <figure ref={ref} className={`week${split?.on ? ' is-split' : ''}`} aria-label={label}>
      <div className="week-plot">
        <div className="week-ticks num" aria-hidden="true">
          {ticks.map((v) => (
            <span key={v} style={{ bottom: `${(v / top) * 100}%` }}>
              {tickLabel(v)}
            </span>
          ))}
        </div>
        <div className="week-area">
          {ticks.map((v) => (
            <i key={v} className={v === 0 ? 'gridline baseline' : 'gridline'} style={{ bottom: `${(v / top) * 100}%` }} />
          ))}
          <ol className="week-bars" style={{ gridTemplateColumns: `repeat(${totals.length}, minmax(0, 1fr))` }}>
            {totals.map((t, i) => (
              <li key={t.day} title={describe(t, i)}>
                <span
                  className={i === last ? 'bar bar-today' : 'bar'}
                  // --i of --n spaces out the columns rising on Stats (.draws-in).
                  style={{ height: `${(t.focusedMs / top) * 100}%`, '--i': i, '--n': totals.length } as CSSProperties}
                >
                  {split?.parts[i]?.map((p) => (
                    <i key={p.subjectId ?? ''} className="bar-part" style={{ ...subjectStyle(subjectOf(p)), flexGrow: p.focusedMs }} />
                  ))}
                </span>
                <span className="sr-only">{describe(t, i)}</span>
              </li>
            ))}
          </ol>
          {average !== undefined && average > 0 && (
            <div className="reference" style={{ bottom: `${(average / top) * 100}%` }} aria-hidden="true" />
          )}
        </div>
      </div>
      <div className="week-days" style={{ gridTemplateColumns: `repeat(${totals.length}, minmax(0, 1fr))` }} aria-hidden="true">
        {totals.map((t, i) => (
          <span key={t.day} className={i === last ? 'is-today' : undefined}>
            {tight ? weekday.format(t.day) : byWeekday || (last - i) % every === 0 ? name(t, i) : ''}
          </span>
        ))}
      </div>
    </figure>
  );
}
