// Today as a time axis, with each session drawn at its real start and length.
// Focus blocks take their subject's colour (the accent when there is none).
// Positioned HTML rather than SVG, so labels keep their size at every width.

import { useLayoutEffect, useRef } from 'react';
import type { SessionRecord } from '../engine/pomodoro';
import type { Subject } from '../study/subjects';
import { formatTime } from './format';
import { studyLabel, subjectStyle } from './subjectStyle';
import { useWidth } from './useWidth';

export interface LiveBlock {
  startedAt: number;
  /** Time counted down so far, drawn solid; the rest of the plan is dashed. */
  elapsedEnd: number;
  endsAt: number;
  isFocus: boolean;
  subjectId?: string;
}

type Kind = 'focus' | 'early' | 'break' | 'planned';

const KIND_LABEL: Record<Kind, string> = {
  focus: 'Focus',
  early: 'Stopped early',
  break: 'Break',
  planned: 'Planned',
};

const HOUR = 3_600_000;
/** A focus block that ended this recently has just been finished: it settles into place. */
const LANDING_MS = 3_000;
/** The flight from the countdown's bar, once the full-screen view has closed. */
const FLIGHT = { delay: 350, duration: 900, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' } as const;
const MIN_SPAN = 6 * HOUR;
/** Room one time label needs, e.g. "12:00 PM" at 12px plus air. */
const LABEL_PX = 76;

function kindOf(s: SessionRecord): Kind {
  if (s.phase !== 'focus') return 'break';
  return s.completed ? 'focus' : 'early';
}

/** The visible window: whole hours around the day's sessions and now, at least six hours wide. */
export function axisRange(sessions: SessionRecord[], now: number, live: LiveBlock | undefined, dayStart: number) {
  const dayEnd = dayStart + 24 * HOUR;
  const starts = [now, ...sessions.map((s) => s.startedAt), ...(live ? [live.startedAt] : [])];
  const ends = [now, ...sessions.map((s) => s.endedAt), ...(live ? [live.endsAt] : [])];
  let from = Math.max(dayStart, Math.floor(Math.min(...starts) / HOUR) * HOUR);
  let to = Math.min(dayEnd, Math.ceil(Math.max(...ends) / HOUR) * HOUR);
  if (to - from < MIN_SPAN) {
    to = Math.min(dayEnd, from + MIN_SPAN);
    from = Math.max(dayStart, to - MIN_SPAN);
  }
  return { from, to };
}

export function DayStrip(props: {
  sessions: SessionRecord[];
  live?: LiveBlock;
  now: number;
  dayStart: number;
  subjects: Map<string, Subject>;
}) {
  const { sessions, live, now, dayStart, subjects } = props;
  const { from, to } = axisRange(sessions, now, live, dayStart);
  const span = to - from;
  const x = (t: number) => `${((Math.min(Math.max(t, from), to) - from) / span) * 100}%`;
  const w = (a: number, b: number) => `${(Math.max(0, Math.min(b, to) - Math.max(a, from)) / span) * 100}%`;

  // As many hourly labels as fit; a coarser whole-hour step when they don't.
  const [ref, width] = useWidth<HTMLElement>();
  const hours = span / HOUR;
  const fit = width > 0 ? Math.max(2, Math.floor(width / LABEL_PX)) : 8;
  const step = [1, 2, 3, 4, 6].find((h) => Math.floor(hours / h) + 1 <= fit) ?? 6;
  const ticks: number[] = [];
  for (let t = from; t <= to; t += step * HOUR) ticks.push(t);

  const subjectOf = (id: string | undefined) => (id ? subjects.get(id) : undefined);
  const kinds = new Set<Kind>(sessions.map(kindOf));
  if (live?.isFocus) kinds.add('focus');
  if (live && !live.isFocus) kinds.add('break');
  if (live) kinds.add('planned');
  // The legend names each subject on the strip; "Focus" only stands for untagged focus.
  const shown = [...new Set([...sessions.filter((s) => s.phase === 'focus').map((s) => s.subjectId), ...(live?.isFocus ? [live.subjectId] : [])])];
  const legendSubjects = shown.map(subjectOf).filter((s): s is Subject => Boolean(s));
  const untaggedFocus = shown.some((id) => !subjectOf(id));
  const hasLanded = (s: SessionRecord) => kindOf(s) === 'focus' && now - s.endedAt < LANDING_MS;

  // The session that has just finished lifts off its part of the countdown's bar and lands on its
  // place in the day. With no bar to leave from (a session added by hand) it settles in place (CSS).
  const track = useRef<HTMLDivElement>(null);
  const landing = sessions.findLast(hasLanded)?.startedAt;
  useLayoutEffect(() => {
    if (landing === undefined || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const block = track.current?.querySelector<HTMLElement>(`[data-start="${landing}"]`);
    const from = document.querySelector('.cyclebar-seg.is-finishing')?.getBoundingClientRect();
    if (!block || !from?.width) return;
    block.style.animation = 'none'; // instead of the plain settle
    const to = block.getBoundingClientRect();
    const start = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;
    block.style.transformOrigin = '0 0';
    block.style.zIndex = '2';
    const flight = block.animate(
      [
        { transform: start, backgroundColor: 'var(--accent)' },
        { transform: 'none', backgroundColor: getComputedStyle(block).backgroundColor },
      ],
      FLIGHT,
    );
    flight.onfinish = () => {
      block.style.zIndex = '';
    };
    return () => flight.cancel();
  }, [landing]);

  const blockClass = (kind: Kind, subjectId?: string) => `block block-${kind}${subjectOf(subjectId) ? ' has-subject' : ''}`;

  return (
    <figure ref={ref} className="strip" aria-label="Today's sessions on a timeline">
      {kinds.size > 0 && (
        <figcaption className="legend">
          {legendSubjects.map((s) => (
            <span key={s.id} style={subjectStyle(s)}>
              <i className="swatch block-focus has-subject" aria-hidden="true" />
              {s.name}
            </span>
          ))}
          {(['focus', 'early', 'break', 'planned'] as const)
            .filter((k) => kinds.has(k) && (k !== 'focus' || untaggedFocus))
            .map((k) => (
              <span key={k}>
                <i className={`swatch block-${k}`} aria-hidden="true" />
                {k === 'focus' && legendSubjects.length ? 'No subject' : KIND_LABEL[k]}
              </span>
            ))}
        </figcaption>
      )}
      <div ref={track} className="strip-track">
        {sessions.map((s) => (
          <span
            key={`${s.startedAt}-${s.phase}`}
            data-start={s.phase === 'focus' ? s.startedAt : undefined}
            className={`${blockClass(kindOf(s), s.subjectId)}${hasLanded(s) ? ' lands' : ''}`}
            style={{ left: x(s.startedAt), width: w(s.startedAt, s.endedAt), ...subjectStyle(subjectOf(s.subjectId)) }}
            title={`${s.phase === 'focus' ? studyLabel(subjectOf(s.subjectId), s.topic, 'Focus') : KIND_LABEL.break}${s.phase === 'focus' && !s.completed ? ' (stopped early)' : ''} · ${formatTime(s.startedAt)}–${formatTime(s.endedAt)}`}
          />
        ))}
        {live && (
          <>
            <span
              className={blockClass('planned', live.isFocus ? live.subjectId : undefined)}
              style={{ left: x(live.startedAt), width: w(live.startedAt, live.endsAt), ...subjectStyle(subjectOf(live.isFocus ? live.subjectId : undefined)) }}
            />
            <span
              className={blockClass(live.isFocus ? 'focus' : 'break', live.isFocus ? live.subjectId : undefined)}
              style={{ left: x(live.startedAt), width: w(live.startedAt, live.elapsedEnd), ...subjectStyle(subjectOf(live.isFocus ? live.subjectId : undefined)) }}
            />
          </>
        )}
        <span className="now-line" style={{ left: x(now) }} aria-hidden="true" />
      </div>
      <div className="strip-axis num" aria-hidden="true">
        {ticks.map((t, i) => (
          <span
            key={t}
            style={{ left: x(t) }}
            className={i === 0 ? 'first' : i === ticks.length - 1 && t === to ? 'last' : undefined}
          >
            {formatTime(t)}
          </span>
        ))}
      </div>
    </figure>
  );
}
