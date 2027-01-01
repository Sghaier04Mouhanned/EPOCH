// Epoch Wrapped: a calendar year of focus, summed up. Pure, so every card's
// figure is tested; the cards themselves only format what this returns.
// Nothing leaves the device: this runs on the history already in the browser.

import type { SessionRecord } from '../engine/pomodoro';
import type { DayPlan } from '../study/plans';
import { addDays, startOfDay } from './day';
import { longestStreak, mondayFirst } from './range';
import { planVsReality, timeBySubject, type PlanReality, type SubjectTime } from './subjects';
import { cleanTopic, topicKey, type Subject } from '../study/subjects';

/** Below this many completed epochs a year has too little to say. */
export const MIN_WRAP_EPOCHS = 20;

export type Personality = 'steady' | 'marathoner' | 'earlyBird' | 'nightOwl' | 'weekendWarrior' | 'explorer' | 'focused';

export interface WrapData {
  year: number;
  /** True while the year is still running (December's "so far"). */
  partial: boolean;
  focusedMs: number;
  epochs: number;
  activeDays: number;
  /** Days from the first focus of the year to today (or the year's end): the base for "studied on X% of days". */
  daysElapsed: number;
  /** The first day with focus this year. */
  firstDay: number;
  subjects: SubjectTime[];
  topTopic?: { subjectId: string; topic: string; epochs: number; focusedMs: number };
  personality: Personality;
  /** The figures the personality was chosen from, for its card. */
  habits: PersonalityInputs;
  golden: { weekday: number; hour: number; focusedMs: number };
  bigDay: { day: number; focusedMs: number };
  longestStreak: number;
  busiestMonth: { month: number; focusedMs: number };
  plans?: PlanReality;
  growth?: { fromMonth: number; fromAverageMs: number; toMonth: number; toAverageMs: number };
  newSubjects: number;
}

/** Wrapped opens once a year, on this day of December, and stays open through January. */
export const WRAP_OPENS_DAY = 27;

/**
 * Which year to wrap on `now`: the current year from 27 December, the year
 * just ended through January, and none the rest of the year.
 */
export function wrapYear(now: number): number | undefined {
  const d = new Date(now);
  if (d.getMonth() === 11 && d.getDate() >= WRAP_OPENS_DAY) return d.getFullYear();
  if (d.getMonth() === 0) return d.getFullYear() - 1;
  return undefined;
}

/** Completed focus epochs that started in `year`. */
export function wrapEpochs(sessions: SessionRecord[], year: number): number {
  return sessions.filter((s) => s.phase === 'focus' && s.completed && new Date(s.startedAt).getFullYear() === year).length;
}

export function computeWrap(
  allSessions: SessionRecord[],
  allPlans: DayPlan[],
  subjects: Subject[],
  year: number,
  now: number,
): WrapData | undefined {
  const from = new Date(year, 0, 1).getTime();
  const end = new Date(year + 1, 0, 1).getTime();
  const sessions = allSessions.filter((s) => s.startedAt >= from && s.startedAt < end && s.startedAt <= now);
  const focus = sessions.filter((s) => s.phase === 'focus');
  const epochs = focus.filter((s) => s.completed).length;
  if (epochs < MIN_WRAP_EPOCHS) return undefined;

  const focusedMs = focus.reduce((sum, s) => sum + s.actualMs, 0);
  // Count days from the first epoch of the year, so starting in November isn't "5% of the year".
  const firstDay = startOfDay(Math.min(...focus.map((s) => s.startedAt)));
  const lastDay = Math.min(startOfDay(now), addDays(end, -1));
  let daysElapsed = 0;
  for (let d = firstDay; d <= lastDay; d = addDays(d, 1)) daysElapsed += 1;

  // Per day, per month, per weekday-hour.
  const perDay = new Map<number, number>();
  const perMonth = new Array<number>(12).fill(0);
  const activePerMonth = new Array<Set<number>>(12).fill(null as never).map(() => new Set<number>());
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  let early = 0;
  let late = 0;
  let weekend = 0;
  for (const s of focus) {
    const d = new Date(s.startedAt);
    const day = startOfDay(s.startedAt);
    perDay.set(day, (perDay.get(day) ?? 0) + s.actualMs);
    perMonth[d.getMonth()]! += s.actualMs;
    activePerMonth[d.getMonth()]!.add(day);
    grid[mondayFirst(d.getDay())]![d.getHours()]! += s.actualMs;
    if (d.getHours() < 10) early += s.actualMs;
    if (d.getHours() >= 20) late += s.actualMs;
    if (d.getDay() === 0 || d.getDay() === 6) weekend += s.actualMs;
  }
  const activeDays = perDay.size;

  const subjectRows = timeBySubject(focus).filter((r) => r.subjectId);

  // The topic with the most completed epochs, across subjects.
  const topics = new Map<string, { subjectId: string; topic: string; epochs: number; focusedMs: number }>();
  for (const s of focus) {
    const topic = cleanTopic(s.topic);
    if (!s.subjectId || !topic) continue;
    const key = `${s.subjectId}\u0000${topicKey(topic)}`;
    const t = topics.get(key) ?? { subjectId: s.subjectId, topic, epochs: 0, focusedMs: 0 };
    if (s.completed) t.epochs += 1;
    t.focusedMs += s.actualMs;
    topics.set(key, t);
  }
  const topTopic = [...topics.values()].sort((a, b) => b.epochs - a.epochs || b.focusedMs - a.focusedMs)[0];

  let golden = { weekday: 0, hour: 0, focusedMs: -1 };
  grid.forEach((row, w) =>
    row.forEach((ms, h) => {
      if (ms > golden.focusedMs) golden = { weekday: w === 6 ? 0 : w + 1, hour: h, focusedMs: ms };
    }),
  );

  const [bigDayKey, bigDayMs] = [...perDay.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
  const busiest = perMonth.reduce((best, ms, m) => (ms > best.focusedMs ? { month: m, focusedMs: ms } : best), { month: 0, focusedMs: -1 });

  const plans = allPlans.filter((p) => p.day.startsWith(`${year}-`) && p.items.length);
  const reality = plans.length ? planVsReality(plans, sessions) : undefined;

  // Growth: average per active day, first month with focus against the latest,
  // once they are far enough apart (at least two months) to say something.
  const months = activePerMonth.map((days, m) => ({ m, days: days.size })).filter((x) => x.days > 0);
  const growth =
    months.length >= 2 && months.at(-1)!.m - months[0]!.m >= 2
      ? {
          fromMonth: months[0]!.m,
          fromAverageMs: Math.round(perMonth[months[0]!.m]! / months[0]!.days),
          toMonth: months.at(-1)!.m,
          toAverageMs: Math.round(perMonth[months.at(-1)!.m]! / months.at(-1)!.days),
        }
      : undefined;

  const habits: PersonalityInputs = {
    activeShare: activeDays / daysElapsed,
    averagePerActiveDayMs: focusedMs / activeDays,
    earlyShare: early / focusedMs,
    lateShare: late / focusedMs,
    weekendShare: weekend / focusedMs,
    subjectCount: subjectRows.length,
  };
  const personality = choosePersonality(habits);

  return {
    year,
    partial: now < end,
    focusedMs,
    epochs,
    activeDays,
    daysElapsed,
    firstDay,
    subjects: subjectRows,
    topTopic,
    personality,
    habits,
    golden,
    bigDay: { day: bigDayKey, focusedMs: bigDayMs },
    longestStreak: longestStreak(sessions),
    busiestMonth: busiest,
    plans: reality,
    growth,
    newSubjects: subjects.filter((s) => s.createdAt >= from && s.createdAt < end && subjectRows.some((r) => r.subjectId === s.id)).length,
  };
}

export interface PersonalityInputs {
  activeShare: number;
  averagePerActiveDayMs: number;
  earlyShare: number;
  lateShare: number;
  weekendShare: number;
  subjectCount: number;
}

const HOUR = 3_600_000;

/** The first pattern that fits, strongest habits first. */
export function choosePersonality(x: PersonalityInputs): Personality {
  if (x.activeShare >= 0.7) return 'steady';
  if (x.averagePerActiveDayMs >= 4 * HOUR) return 'marathoner';
  if (x.earlyShare >= 0.4) return 'earlyBird';
  if (x.lateShare >= 0.3) return 'nightOwl';
  if (x.weekendShare >= 0.4) return 'weekendWarrior';
  if (x.subjectCount >= 5) return 'explorer';
  return 'focused';
}
