// Today as a time axis, with each session drawn at its real start and length.
// Focus blocks take their subject's colour (the accent when there is none).
// Positioned HTML rather than SVG, so labels keep their size at every width.
// Moving across it (or tapping, or the arrow keys) reads the session at that time.

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { SessionRecord } from '../engine/pomodoro';
import type { Subject } from '../study/subjects';
import { formatDuration, formatTime } from './format';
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

/** The span at time `t`, or the nearest one within `slack` of it, so a sliver of a session can still be pointed at. */
export function spanAt(spans: { startedAt: number; endedAt: number }[], t: number, slack: number): number {
  let best = -1;
  let nearest = slack;
  spans.forEach((s, i) => {
    const away = Math.max(s.startedAt - t, t - s.endedAt, 0);
    if (away < nearest || (away === 0 && nearest > 0)) {
      best = i;
      nearest = away;
    }
  });
  return best;
}

/** The visible window: whole hours around the day's sessions and now, at least six hours wide. */
export function axisRange(sessions: SessionRecord[], now: number, live: LiveBlock | undefined, dayStart: number) {
  const dayEnd = dayStart + 24 * HOUR;
  const starts = [now, ...sessions.map((s) => s.startedAt), ...(live ? [live.startedAt] : [])];
  const ends = [now, ...sessions.map((s) => s.endedAt), ...(live ? [live.endsAt] : [])];
  // Hours are counted from midnight, so they stay whole in time zones half an hour off the rest.
  let from = Math.max(dayStart, dayStart + Math.floor((Math.min(...starts) - dayStart) / HOUR) * HOUR);
  let to = Math.min(dayEnd, dayStart + Math.ceil((Math.max(...ends) - dayStart) / HOUR) * HOUR);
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

  // What the readout can name: each session, then the phase on the timer now.
  const spans = [
    ...sessions.map((s) => ({
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      name: s.phase === 'focus' ? studyLabel(subjectOf(s.subjectId), s.topic, 'Focus') : KIND_LABEL.break,
      detail: `${formatTime(s.startedAt)}–${formatTime(s.endedAt)} · ${formatDuration(s.actualMs)}${s.completed ? '' : ' · stopped early'}`,
    })),
    ...(live
      ? [
          {
            startedAt: live.startedAt,
            endedAt: live.endsAt,
            name: live.isFocus ? studyLabel(subjectOf(live.subjectId), undefined, 'Focus') : KIND_LABEL.break,
            detail: `on the timer now, ends ${formatTime(live.endsAt)}`,
          },
        ]
      : []),
  ];
  const [readAt, setReadAt] = useState<number>();
  const at = readAt === undefined ? undefined : Math.min(Math.max(readAt, from), to);
  const read = at === undefined ? -1 : spanAt(spans, at, width > 0 ? (4 / width) * span : 0);
  const share = at === undefined ? 0 : (at - from) / span;

  const point = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setReadAt(from + ((e.clientX - box.left) / box.width) * span);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return setReadAt(undefined);
    const last = spans.length - 1;
    if (last < 0) return;
    const middle = (i: number) => (spans[i]!.startedAt + spans[i]!.endedAt) / 2;
    // From between two sessions, the next one either way; with nothing read yet, the latest.
    const after = at === undefined ? last : spans.findIndex((_, i) => middle(i) > at);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? last
          : e.key === 'ArrowRight'
            ? read >= 0 ? read + 1 : after < 0 ? last : after
            : e.key === 'ArrowLeft'
              ? read >= 0 ? read - 1 : at === undefined || after < 0 ? last : after - 1
              : undefined;
    if (next === undefined) return;
    e.preventDefault();
    setReadAt(middle(Math.min(last, Math.max(0, next))));
  };
  const readClass = (i: number) => (read === i ? ' is-read' : '');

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
      <div
        ref={track}
        className={`strip-track${read >= 0 ? ' is-reading' : ''}`}
        role="group"
        aria-label="Sessions today. The arrow keys read them one by one."
        tabIndex={spans.length ? 0 : undefined}
        onPointerMove={point}
        onPointerDown={point}
        // A tapped session stays named until something else is tapped.
        onPointerLeave={(e) => e.pointerType === 'mouse' && setReadAt(undefined)}
        onBlur={() => setReadAt(undefined)}
        onKeyDown={onKeyDown}
      >
        {sessions.map((s, i) => (
          <span
            key={`${s.startedAt}-${s.phase}`}
            data-start={s.phase === 'focus' ? s.startedAt : undefined}
            className={`${blockClass(kindOf(s), s.subjectId)}${hasLanded(s) ? ' lands' : ''}${readClass(i)}`}
            style={{ left: x(s.startedAt), width: w(s.startedAt, s.endedAt), ...subjectStyle(subjectOf(s.subjectId)) }}
          />
        ))}
        {live && (
          <>
            <span
              className={blockClass('planned', live.isFocus ? live.subjectId : undefined) + readClass(sessions.length)}
              style={{ left: x(live.startedAt), width: w(live.startedAt, live.endsAt), ...subjectStyle(subjectOf(live.isFocus ? live.subjectId : undefined)) }}
            />
            <span
              className={blockClass(live.isFocus ? 'focus' : 'break', live.isFocus ? live.subjectId : undefined) + readClass(sessions.length)}
              style={{ left: x(live.startedAt), width: w(live.startedAt, live.elapsedEnd), ...subjectStyle(subjectOf(live.isFocus ? live.subjectId : undefined)) }}
            />
          </>
        )}
        <span className="now-line" style={{ left: x(now) }} aria-hidden="true" />
        {at !== undefined && <span className="read-line" style={{ left: `${share * 100}%` }} aria-hidden="true" />}
        <span className="read-tip num" aria-live="polite" hidden={at === undefined} style={{ left: `${share * 100}%`, transform: `translateX(${-share * 100}%)` }}>
          {at !== undefined && (read >= 0 ? <><b>{spans[read]!.name}</b> {spans[read]!.detail}</> : formatTime(at))}
        </span>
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
