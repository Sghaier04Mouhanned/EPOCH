// The drawings in Wrapped. Each one is the year's own data, drawn flat in
// white on its card's field or in the subjects' colours on ink. They are
// pictures of what the card says in words, so readers of the page skip them.

import type { CSSProperties } from 'react';
import type { YearDay } from '../stats/year';
import type { Subject } from '../study/subjects';
import { hourWindow } from './Heatmap';

const colourOf = (subject: Subject | undefined) => (subject ? `var(--subject-${subject.colour})` : 'var(--accent)');

/** With fewer days than this the ring keeps empty places, so a few days don't become a fan of wedges. */
const MIN_RAYS = 24;
const SIZE = 400;
const INNER = 112;
const OUTER = 196;

/**
 * The year as a ring, clockwise from the top: a ray for each day, as long as
 * that day's focus. In white, or given the subjects in the colour of the one
 * studied most that day.
 */
export function YearRing({ days, subjects }: { days: YearDay[]; subjects?: Map<string, Subject> }) {
  const max = Math.max(1, ...days.map((d) => d.focusedMs));
  const places = Math.max(MIN_RAYS, days.length);
  const width = Math.min(13, ((2 * Math.PI * INNER) / places) * 0.62);
  return (
    <svg className="year-ring" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
      {Array.from({ length: places }, (_, i) => {
        const d = days[i];
        const a = (i / places) * 2 * Math.PI - Math.PI / 2;
        const length = d?.focusedMs ? 8 + (d.focusedMs / max) * (OUTER - INNER - 8) : 3;
        const point = (r: number) => [SIZE / 2 + Math.cos(a) * r, SIZE / 2 + Math.sin(a) * r].map((v) => v.toFixed(2));
        const [x1, y1] = point(INNER);
        const [x2, y2] = point(INNER + length);
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            pathLength={1}
            className={d?.focusedMs ? undefined : 'is-empty'}
            stroke={subjects && d?.focusedMs ? colourOf(d.subjectId ? subjects.get(d.subjectId) : undefined) : 'currentColor'}
            strokeWidth={width}
            style={{ '--at': i / places } as CSSProperties}
          />
        );
      })}
    </svg>
  );
}

/**
 * A field of equal squares, a run of them for each group: hours by subject,
 * days, epochs. The squares grow to fill the space they are given, from its
 * top left, or standing on its floor.
 */
export function Squares(props: { groups: { count: number; subject?: Subject; quiet?: boolean; white?: boolean }[]; columns?: number; byColumn?: number; onFloor?: boolean }) {
  const total = props.groups.reduce((sum, g) => sum + g.count, 0);
  const columns = props.byColumn ? Math.ceil(total / props.byColumn) : (props.columns ?? Math.max(1, Math.ceil(Math.sqrt(total * 1.2))));
  const rows = props.byColumn ?? Math.ceil(total / columns);
  let at = 0;
  return (
    <svg className="squares" viewBox={`0 0 ${columns * 10 - 1.6} ${rows * 10 - 1.6}`} style={{ maxWidth: columns * 60 }} preserveAspectRatio={props.onFloor ? 'xMinYMax' : 'xMinYMin'} aria-hidden="true">
      {props.groups.map((g, k) => {
        let path = '';
        for (let n = 0; n < g.count; n += 1, at += 1) {
          const [x, y] = props.byColumn ? [Math.floor(at / rows), at % rows] : [at % columns, Math.floor(at / columns)];
          path += `M${x * 10 + 1.4} ${y * 10}h5.6a1.4 1.4 0 0 1 1.4 1.4v5.6a1.4 1.4 0 0 1-1.4 1.4h-5.6a1.4 1.4 0 0 1-1.4-1.4v-5.6a1.4 1.4 0 0 1 1.4-1.4z`;
        }
        return (
          <path
            key={k}
            d={path}
            fill={g.white || g.quiet ? 'currentColor' : colourOf(g.subject)}
            opacity={g.quiet ? 0.24 : undefined}
            style={{ '--i': Math.min(k, 8) } as CSSProperties}
          />
        );
      })}
    </svg>
  );
}

export interface ColumnLabel {
  at: number;
  text: string;
  /** Written above the column, for the ones the card talks about. */
  above?: boolean;
}

/** Columns from a shared baseline. The lit ones are what the card is about; an empty one keeps a tick. */
export function Columns(props: { values: number[]; lit?: (i: number) => boolean; labels?: ColumnLabel[]; className?: string }) {
  const { values, lit } = props;
  const n = values.length;
  const max = Math.max(1, ...values);
  // A label stands on its column's middle, except near an end, where it lines up with the edge.
  const place = (i: number): CSSProperties => {
    const x = ((i + 0.5) / n) * 100;
    return x < 12 ? { left: `${(i / n) * 100}%` } : x > 88 ? { right: `${(1 - (i + 1) / n) * 100}%` } : { left: `${x}%`, transform: 'translateX(-50%)' };
  };
  const above = props.labels?.filter((l) => l.above) ?? [];
  const below = props.labels?.filter((l) => !l.above) ?? [];
  return (
    <div className={`columns${above.length ? ' has-above' : ''}${props.className ? ` ${props.className}` : ''}`} aria-hidden="true">
      <div className="columns-plot" style={{ gap: n > 60 ? 1 : n > 24 ? 3 : 6 }}>
        {values.map((v, i) => (
          <i key={i} className={v <= 0 ? 'is-empty' : !lit || lit(i) ? undefined : 'is-quiet'} style={{ height: `${(v / max) * 100}%`, '--at': i / n } as CSSProperties} />
        ))}
        {above.map((l) => (
          <span key={l.at} style={{ ...place(l.at), bottom: `calc(${(values[l.at]! / max) * 100}% + 8px)` }}>
            {l.text}
          </span>
        ))}
      </div>
      {below.length > 0 && (
        <div className="columns-axis">
          {below.map((l) => (
            <span key={l.at} style={place(l.at)}>
              {l.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** The week by the hour, from the first hour with focus to the last: a dot for each, as large as its focus, the golden one in white. */
export function WeekDots(props: { week: number[][]; gold: { row: number; hour: number }; days: string[]; hour: (h: number) => string }) {
  const max = Math.max(1, ...props.week.flat());
  const { from, to } = hourWindow(props.week);
  return (
    <div className="week-dots" style={{ gridTemplateColumns: `auto repeat(${to - from}, minmax(0, 1fr))` }} aria-hidden="true">
      {props.week.map((row, d) => (
        <div key={d} className="week-dots-row">
          <span>{props.days[d]}</span>
          {row.slice(from, to).map((ms, i) => (
            <i key={i} className={d === props.gold.row && from + i === props.gold.hour ? 'is-gold' : undefined} style={{ '--size': ms ? 0.28 + 0.72 * Math.sqrt(ms / max) : 0.1, '--i': d + i } as CSSProperties} />
          ))}
        </div>
      ))}
      <span />
      {Array.from({ length: to - from }, (_, i) => (
        <span key={i} className="week-dots-hour">
          {i % Math.ceil((to - from) / 5) === 0 && <span>{props.hour(from + i)}</span>}
        </span>
      ))}
    </div>
  );
}
