// Focus per day as columns on a round time scale, today's column in the one
// data hue. Seven days get weekday names; longer ranges get a date every few
// columns, always ending on today. Given each day's subjects, the columns can
// split into their colours, or follow one subject with the rest in grey.
// Moving across them (or tapping, or the arrow keys) reads a day.

import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { DayTotal } from '../stats/day';
import { shareOut, type DayPart } from '../stats/subjects';
import type { Subject } from '../study/subjects';
import { formatDuration, plural } from './format';
import { subjectName, subjectStyle } from './subjectStyle';
import { useWidth } from './useWidth';

const MIN = 60_000;
const STEPS = [15, 30, 60, 120, 180, 240].map((m) => m * MIN);
const MAX_TICKS = 6;
const MAX_DATE_LABELS = 6;
/** Room one date label needs ("Nov 28", "Today") at 12px, plus air. */
const DATE_LABEL_PX = 60;
/** The axis beside the plot, in step with .week-plot. */
const AXIS_PX = 44;
/** The readout's width where there is room for it, and how far it stands from its column. */
const TIP_PX = 212;
const TIP_GAP_PX = 10;
const TIP_ROWS = 5;
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const tipDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const fullDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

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
  /** Subjects to draw in their colours, the rest of a day in grey above them. Every one when left out. */
  named?: ReadonlySet<string>;
  /** One subject to follow ('' is focus with no subject): it alone keeps its colour. */
  only?: string;
}

const idOf = (part: DayPart) => part.subjectId ?? '';

/**
 * Where the readout goes: beside the column it reads, on the side with room,
 * and as wide as that side allows. Pixels from the plot's left edge.
 */
export function tipPlace(plot: number, columns: number, at: number): { left: number; width: number } {
  const column = plot / columns;
  const before = at * column - TIP_GAP_PX;
  const after = plot - (at + 1) * column - TIP_GAP_PX;
  const width = Math.min(TIP_PX, Math.max(before, after));
  const right = after >= width || after >= before;
  return { left: Math.round(right ? plot - after : before - width), width: Math.round(width) };
}

export function DayColumns(props: {
  totals: DayTotal[];
  average?: number;
  label: string;
  split?: ColumnSplit;
  /** Write the longest day's time above its column. */
  markBest?: boolean;
}) {
  const { totals, average, label, split } = props;
  const max = Math.max(...totals.map((t) => t.focusedMs), average ?? 0);
  const { step, top } = scale(max);
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const last = totals.length - 1;
  const byWeekday = totals.length <= 7;
  // At most six date labels, fewer when the chart is too narrow for them.
  const [ref, width] = useWidth<HTMLElement>();
  const plot = Math.max(0, width - AXIS_PX);
  const fit = width > 0 ? Math.max(2, Math.floor(plot / DATE_LABEL_PX)) : MAX_DATE_LABELS;
  const every = Math.ceil(totals.length / Math.min(MAX_DATE_LABELS, fit));
  const name = (t: DayTotal, i: number) => (i === last ? 'Today' : byWeekday ? weekday.format(t.day) : shortDate.format(t.day));
  // Too narrow for "Today" beside yesterday's name: today is the bright one.
  const tight = byWeekday && width > 0 && plot / totals.length < 36;
  const only = split?.on ? split.only : undefined;
  const isRest = (id: string) => (only !== undefined ? id !== only : split?.named !== undefined && !split.named.has(id));
  const best = props.markBest ? totals.reduce((b, t, i) => (t.focusedMs > (totals[b]?.focusedMs ?? 0) ? i : b), -1) : -1;

  /** A day in words: its time and each subject's share of it, in whole minutes that add up. */
  const read = (i: number) => {
    const day = totals[i]!;
    const parts = split?.on ? (split.parts[i] ?? []) : [];
    const minutes = shareOut(parts.map((p) => p.focusedMs), Math.floor(day.focusedMs / MIN));
    const rows = parts.map((p, k) => ({ id: idOf(p), name: subjectName(split!.subjects, p.subjectId), colour: p.subjectId ? split!.subjects.get(p.subjectId) : undefined, time: formatDuration(minutes[k]! * MIN) }));
    return { total: formatDuration(day.focusedMs), rows };
  };
  const describe = (t: DayTotal, i: number) => {
    const { total, rows } = read(i);
    return `${i === last ? 'Today' : fullDate.format(t.day)}: ${total}${rows.length ? ` (${rows.map((r) => `${r.name} ${r.time}`).join(', ')})` : ''}`;
  };

  const [at, setAt] = useState<number>();
  const point = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.min(last, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * totals.length))));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return setAt(undefined);
    // With nothing read yet, either arrow starts at today.
    const next = { Home: 0, End: last, ArrowLeft: (at ?? last + 1) - 1, ArrowRight: (at ?? last - 1) + 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setAt(Math.min(last, Math.max(0, next)));
  };

  return (
    <figure ref={ref} className={`week${split?.on ? ' is-split' : ''}${only === undefined ? '' : ' is-following'}`} aria-label={label}>
      <div className="week-plot">
        <div className="week-ticks num" aria-hidden="true">
          {ticks.map((v) => (
            <span key={v} style={{ bottom: `${(v / top) * 100}%` }}>
              {tickLabel(v)}
            </span>
          ))}
        </div>
        <div
          className={`week-area${at === undefined ? '' : ' is-reading'}`}
          role="group"
          aria-label="The arrow keys read it day by day."
          tabIndex={0}
          onPointerMove={point}
          onPointerDown={point}
          // A tapped day stays read until something else is tapped.
          onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(undefined)}
          onBlur={() => setAt(undefined)}
          onKeyDown={onKeyDown}
        >
          {ticks.map((v) => (
            <i key={v} className={v === 0 ? 'gridline baseline' : 'gridline'} style={{ bottom: `${(v / top) * 100}%` }} />
          ))}
          <ol className="week-bars" style={{ gridTemplateColumns: `repeat(${totals.length}, minmax(0, 1fr))` }}>
            {totals.map((t, i) => (
              <li key={t.day} className={at === i ? 'is-read' : undefined}>
                <span
                  className={i === last ? 'bar bar-today' : 'bar'}
                  // --i of --n spaces out the columns rising on Stats (.draws-in).
                  style={{ height: `${(t.focusedMs / top) * 100}%`, '--i': i, '--n': totals.length } as CSSProperties}
                >
                  {split?.parts[i]?.map((p) => (
                    <i
                      key={idOf(p)}
                      className={isRest(idOf(p)) ? 'bar-part is-rest' : 'bar-part'}
                      style={{ ...subjectStyle(p.subjectId ? split.subjects.get(p.subjectId) : undefined), flexGrow: p.focusedMs }}
                    />
                  ))}
                </span>
                <span className="sr-only">{describe(t, i)}</span>
              </li>
            ))}
          </ol>
          {average !== undefined && average > 0 && <div className="reference" style={{ bottom: `${(average / top) * 100}%` }} aria-hidden="true" />}
          {best >= 0 && (
            <span className="bar-label num" style={{ left: `clamp(28px, ${((best + 0.5) / totals.length) * 100}%, 100% - 28px)`, bottom: `${(totals[best]!.focusedMs / top) * 100}%` }} aria-hidden="true">
              {formatDuration(totals[best]!.focusedMs)}
            </span>
          )}
          {at !== undefined && (
            <div className="chart-tip num" aria-hidden="true" style={tipPlace(plot, totals.length, at)}>
              <Reading day={at === last ? 'Today' : tipDate.format(totals[at]!.day)} only={only} {...read(at)} />
            </div>
          )}
          <span className="sr-only" aria-live="polite">
            {at !== undefined && describe(totals[at]!, at)}
          </span>
        </div>
      </div>
      <div className={byWeekday ? 'week-days' : 'week-days is-dates'} style={{ gridTemplateColumns: `repeat(${totals.length}, minmax(0, 1fr))` }} aria-hidden="true">
        {totals.map((t, i) => (
          <span key={t.day} className={i === last ? 'is-today' : undefined}>
            {tight ? weekday.format(t.day) : byWeekday || (last - i) % every === 0 ? name(t, i) : ''}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** What the readout says of a day: its time first, then the day, then each subject's part of it. */
function Reading(props: { day: string; total: string; only?: string; rows: { id: string; name: string; colour?: Subject; time: string }[] }) {
  const { day, total, rows, only } = props;
  if (only !== undefined) {
    return (
      <>
        <b>{rows.find((r) => r.id === only)?.time ?? formatDuration(0)}</b>
        <span>{day}</span>
        <span>of {total} that day</span>
      </>
    );
  }
  const shown = rows.length > TIP_ROWS + 1 ? rows.slice(0, TIP_ROWS) : rows;
  return (
    <>
      <b>{total}</b>
      <span>{day}</span>
      {shown.length > 0 && (
        <ul>
          {shown.map((r) => (
            <li key={r.id} style={subjectStyle(r.colour)}>
              <i className="dot dot-subject" aria-hidden="true" />
              <span>{r.name}</span>
              <span>{r.time}</span>
            </li>
          ))}
        </ul>
      )}
      {shown.length < rows.length && <span>and {plural(rows.length - shown.length, 'more subject')}</span>}
    </>
  );
}
