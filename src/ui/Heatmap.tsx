// When the focus falls in the week: an average Monday to Sunday by the hour,
// with each weekday's daily average beside its row. One hue, stepping from
// the panel's own raised tone to the full colour (the accent, or the subject
// being looked at). Hours with no focus on any day are trimmed from the ends,
// keeping at least eight. Pointing at an hour, tapping it or moving with the
// arrow keys reads it in the heading.

import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { RangeStats } from '../stats/range';
import { formatDuration } from './format';

const STEPS = [0.25, 0.5, 0.75, 1];
const MIN_HOURS = 8;
const hourFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric' });
const dayShort = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dayLong = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
/** 5 Jan 2026 is a Monday: a date to name the week's rows and the hours with. */
const at = (row: number, hour = 12) => new Date(2026, 0, 5 + row, hour);

export function hourWindow(matrix: number[][]): { from: number; to: number } {
  const active = [...Array(24).keys()].filter((h) => matrix.some((row) => (row[h] ?? 0) > 0));
  let from = active.length ? active[0]! : 8;
  let to = active.length ? active[active.length - 1]! + 1 : 16;
  if (to - from < MIN_HOURS) {
    // Widen into the later hours, and back into earlier ones only at midnight.
    to = Math.min(24, from + MIN_HOURS);
    from = Math.min(from, to - MIN_HOURS);
  }
  return { from, to };
}

/** The colour step (0 = empty, 1-4) for a cell's share of the busiest cell. */
export function level(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return STEPS.findIndex((s) => value / max <= s) + 1;
}

/** Focus in each hour of an average Monday, Tuesday and so on: the sums shared among the days they came from. */
export function averageWeek(stats: Pick<RangeStats, 'matrix' | 'weekdays'>): number[][] {
  return stats.matrix.map((row, d) => row.map((ms) => ms / Math.max(1, stats.weekdays[d]!.count)));
}

interface Hour {
  row: number;
  hour: number;
}

/** The hour with the most focus, the first of equals; undefined when there is none. */
export function busiest(week: number[][]): Hour | undefined {
  let best: Hour | undefined;
  week.forEach((row, d) =>
    row.forEach((ms, h) => {
      if (ms > (best ? week[best.row]![best.hour]! : 0)) best = { row: d, hour: h };
    }),
  );
  return best;
}

/** `whole` is the same period with every subject in it: its hours are the ones shown, so narrowing to a subject doesn't move them. */
export function HoursPanel({ stats, whole, style, wide }: { stats: RangeStats; whole: RangeStats; style?: CSSProperties; wide?: boolean }) {
  const week = averageWeek(stats);
  const { from, to } = hourWindow(whole.matrix);
  const hours = [...Array(to - from).keys()].map((i) => from + i);
  const peak = busiest(week);
  const max = peak ? week[peak.row]![peak.hour]! : 0;
  const bestDay = Math.max(...stats.weekdays.map((w) => w.averageMs));
  const [read, setRead] = useState<Hour>();
  // One of each weekday in a week; in longer periods a row is an average of several.
  const single = stats.days.length <= 7;
  const dayName = (row: number) => `${dayLong.format(at(row))}${single ? '' : 's'}`;
  const span = ({ row, hour }: Hour) => hourFormat.formatRange(at(row, hour), at(row, hour + 1));

  const point = (e: PointerEvent<HTMLElement>) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-hour]');
    if (cell) setRead({ row: Number(cell.dataset.row), hour: Number(cell.dataset.hour) });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return setRead(undefined);
    const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!move) return;
    e.preventDefault();
    // The first key reads the busiest hour.
    if (!read) return setRead(peak ?? { row: 0, hour: from });
    setRead({ row: Math.min(6, Math.max(0, read.row + move[0]!)), hour: Math.min(to - 1, Math.max(from, read.hour + move[1]!)) });
  };

  return (
    <section className={`panel ${wide ? 'span-12' : 'span-8'} hours-panel`} aria-labelledby="hours-title" style={style}>
      <header className="panel-head">
        <h2 id="hours-title" className="panel-title">
          When you focus
        </h2>
        <p className="panel-meta hours-reading num" aria-live="polite">
          {read ? (
            <>
              <b>{formatDuration(week[read.row]![read.hour]!)}</b> on {dayName(read.row)}, {span(read)}
            </>
          ) : (
            peak && `Busiest: ${dayName(peak.row)}, ${span(peak)}`
          )}
        </p>
      </header>
      <div
        className="heat-grid"
        role="group"
        aria-label="Focus by weekday and hour, on average. The arrow keys read it hour by hour."
        tabIndex={0}
        style={{ gridTemplateColumns: `max-content repeat(${hours.length}, minmax(0, 1fr)) max-content` }}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setRead(undefined)}
        onBlur={() => setRead(undefined)}
        onKeyDown={onKeyDown}
      >
        {week.map((row, d) => {
          const day = stats.weekdays[d]!;
          return (
            <div key={d} className="heat-row">
              <span className="heat-day">{dayShort.format(at(d))}</span>
              {hours.map((h, i) => (
                <span
                  key={h}
                  data-row={d}
                  data-hour={h}
                  className={`heat-cell level-${level(row[h] ?? 0, max)}${read?.row === d && read.hour === h ? ' is-read' : ''}`}
                  // Row plus column: on Stats the cells fill in as a diagonal wave from the top left.
                  style={{ '--w': d + i } as CSSProperties}
                />
              ))}
              <span className={`heat-average num${bestDay > 0 && day.averageMs === bestDay ? ' is-best' : ''}`}>{day.count ? formatDuration(day.averageMs) : '—'}</span>
            </div>
          );
        })}
        <span />
        {hours.map((h, i) => (
          <span key={h} className="heat-hour num" aria-hidden="true">
            {i % 3 === 0 ? hourFormat.format(at(0, h)) : ''}
          </span>
        ))}
        <span className="heat-average heat-hour">a day</span>
      </div>
      <p className="heat-legend" aria-hidden="true">
        Less
        {[1, 2, 3, 4].map((l) => (
          <i key={l} className={`heat-cell level-${l}`} />
        ))}
        More
      </p>
    </section>
  );
}
