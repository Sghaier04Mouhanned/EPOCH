// Changing history by hand: another subject or topic for a session, or time
// studied away from the timer added as a session. Recorded sessions keep the
// times the timer measured; only added ones can move or change length.

import type { Phase, StudyTarget } from '../engine/pomodoro';
import { addDays, startOfDay } from '../stats/day';
import { toStored, type StoredSession } from '../storage/sessions';
import { cleanTopic } from './subjects';

export const MAX_ADDED_MINUTES = 180;
const MINUTE = 60_000;

/** The session with a new subject and topic, or none. Breaks never carry one. */
export function retarget(session: StoredSession, target: StudyTarget | undefined): StoredSession {
  const next: StoredSession = { ...session };
  delete next.subjectId;
  delete next.topic;
  if (session.phase !== 'focus' || !target) return next;
  next.subjectId = target.subjectId;
  const topic = cleanTopic(target.topic);
  if (topic) next.topic = topic;
  return next;
}

export type AddedCheck =
  | { ok: true; session: StoredSession }
  | { ok: false; problem: 'time' | 'length' | 'nextDay' | 'future' }
  | { ok: false; problem: 'overlap'; clash: StoredSession }
  | { ok: false; problem: 'live'; phase: Phase };

/**
 * A focus session added by hand, checked: from 1 to 180 minutes, on the day
 * it starts, over by now, and clear of every other session and of a phase
 * counting now. It counts as a finished epoch.
 */
export function addedSession(input: {
  /** Any moment in the day the session is on. */
  day: number;
  /** Start as "HH:MM", from a time field. */
  start: string;
  minutes: number;
  target: StudyTarget | undefined;
  now: number;
  /** Sessions around that day, to check for overlaps. */
  sessions: StoredSession[];
  /** The added session being edited, which may overlap its old self. */
  replacing?: string;
  /** A phase started (and not finished) by the timer, which runs up to now. */
  live?: { phase: Phase; startedAt: number };
}): AddedCheck {
  const time = /^(\d{1,2}):(\d{2})$/.exec(input.start);
  if (!time) return { ok: false, problem: 'time' };
  const { minutes } = input;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_ADDED_MINUTES) return { ok: false, problem: 'length' };

  const at = new Date(startOfDay(input.day));
  at.setHours(Number(time[1]), Number(time[2]), 0, 0);
  const startedAt = at.getTime();
  const endedAt = startedAt + minutes * MINUTE;
  if (endedAt > addDays(input.day, 1)) return { ok: false, problem: 'nextDay' };
  if (endedAt > input.now) return { ok: false, problem: 'future' };

  const clash = input.sessions.find((s) => s.id !== input.replacing && s.startedAt < endedAt && startedAt < s.endedAt);
  if (clash) return { ok: false, problem: 'overlap', clash };
  if (input.live && input.live.startedAt < endedAt) return { ok: false, problem: 'live', phase: input.live.phase };

  const session = retarget(
    toStored({ phase: 'focus', startedAt, endedAt, plannedMs: minutes * MINUTE, actualMs: minutes * MINUTE, completed: true, added: true }),
    input.target,
  );
  return { ok: true, session };
}

const fieldTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** "HH:MM" (24-hour) for a time field. */
export const timeValue = (t: number): string => fieldTime.format(t);

const STEP = 5 * MINUTE;

/**
 * Where a new session of this length is offered to start, on five minutes and
 * clear of what is there. Today it is the latest free stretch before now; on
 * an earlier day, right after the last session, or 9:00 on an empty one.
 */
export function freeStart(input: {
  /** Any moment in the day. */
  day: number;
  minutes: number;
  now: number;
  sessions: StoredSession[];
  live?: { startedAt: number };
}): string {
  const dayStart = startOfDay(input.day);
  const dayEnd = addDays(dayStart, 1);
  const length = input.minutes * MINUTE;
  const onStep = (t: number) => dayStart + Math.floor((t - dayStart) / STEP) * STEP;
  const nine = new Date(dayStart).setHours(9, 0, 0, 0);

  let end: number;
  if (input.now < dayEnd) {
    end = Math.min(input.now, input.live?.startedAt ?? input.now);
  } else {
    const ends = input.sessions.filter((s) => s.startedAt >= dayStart && s.startedAt < dayEnd).map((s) => s.endedAt);
    end = ends.length ? Math.min(dayEnd, onStep(Math.max(...ends) + STEP - 1) + length) : nine + length;
  }
  // Step back over whatever is in the way until the length fits.
  for (;;) {
    const start = onStep(end - length);
    if (start < dayStart) break;
    const clash = input.sessions.find((s) => s.startedAt < start + length && start < s.endedAt);
    if (!clash) return timeValue(start);
    end = clash.startedAt;
  }
  // The day is full: any time will do, and saving says what it overlaps.
  return timeValue(input.now < dayEnd ? Math.max(dayStart, onStep(input.now - length)) : nine);
}
