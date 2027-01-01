// What the Stats screen shows for a period, as a whole or narrowed to one
// subject. Pure, so the promise that every figure on the screen adds up to
// the others can be tested.

import type { SessionRecord } from '../engine/pomodoro';
import { dayKey, type DayPlan } from '../study/plans';
import { addDays, startOfDay, summarizeDay, type DayTotal, type LiveFocus } from './day';
import { computeRange, type RangeStats } from './range';
import { dailyBySubject, planVsReality, shareOut, timeBySubject, type DayPart, type PlanReality, type SubjectTime } from './subjects';

const MIN = 60_000;
/** A chart of fewer days than this has too little to compare. */
const MIN_DAYS = 7;

export interface StatsView {
  /** The subject the figures are narrowed to ('' is focus with no subject), when it has any time in the period. */
  only?: string;
  /** The period's figures, for that subject or for everything. */
  stats: RangeStats;
  /** Their focus time, in the same whole minutes as the subject's row. */
  focusedMs: number;
  /** The same period with every subject in it. */
  whole: RangeStats;
  /** The period's days to chart: from the first one with focus there ever was, and a week at least. */
  days: DayTotal[];
  /** Each of those days' subjects. */
  parts: DayPart[][];
  /** The first day with focus there is, for that subject or for everything. */
  firstDay?: number;
  /** A session has been finished today, so today is in the streak. */
  todayCounted: boolean;
  rows: SubjectTime[];
  /** Each row's minutes and per cent: whole numbers that add up to the total. */
  minutes: number[];
  shares: number[];
  reality: PlanReality;
}

export function statsView(data: { sessions: SessionRecord[]; plans: DayPlan[] }, live: LiveFocus, now: number, range: number, picked?: string): StatsView {
  const today = startOfDay(now);
  const from = addDays(today, -(range - 1));
  const inRange = data.sessions.filter((s) => s.startedAt >= from);
  const figures = (sessions: SessionRecord[], liveMs: number) =>
    computeRange(sessions, now, range, summarizeDay(sessions.filter((s) => s.startedAt >= today), liveMs).focusedMs);

  const whole = figures(data.sessions, live.focusedMs);
  const rows = timeBySubject(inRange, live);
  const minutes = shareOut(rows.map((r) => r.focusedMs), Math.floor(whole.focusedMs / MIN));
  const at = rows.findIndex((r) => (r.subjectId ?? '') === picked);

  const isPicked = (subjectId: string | undefined) => (subjectId ?? '') === picked;
  const own = at < 0 ? data.sessions : data.sessions.filter((s) => s.phase === 'focus' && isPicked(s.subjectId));
  const stats = at < 0 ? whole : figures(own, isPicked(live.subjectId) ? live.focusedMs : 0);
  const firstDay = (sessions: SessionRecord[]) => {
    const first = sessions.reduce((min, s) => (s.phase === 'focus' ? Math.min(min, s.startedAt) : min), Infinity);
    return Number.isFinite(first) ? startOfDay(first) : undefined;
  };
  const opened = firstDay(data.sessions) ?? today;
  const days = whole.days.filter((d, i) => d.day >= opened || i >= whole.days.length - MIN_DAYS);

  return {
    only: at < 0 ? undefined : picked,
    stats,
    focusedMs: at < 0 ? whole.focusedMs : minutes[at]! * MIN,
    whole,
    days,
    parts: dailyBySubject(inRange, days.map((d) => d.day), live),
    firstDay: firstDay(own),
    todayCounted: own.some((s) => s.phase === 'focus' && s.completed && s.startedAt >= today),
    rows,
    minutes,
    shares: shareOut(rows.map((r) => r.focusedMs), 100),
    reality: planVsReality(data.plans.filter((p) => p.day >= dayKey(from) && p.day <= dayKey(now)), inRange),
  };
}
