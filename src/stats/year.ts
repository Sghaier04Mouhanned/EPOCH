// What Wrapped draws: the year day by day, hour by hour and month by month.
// Pure, beside wrap.ts, whose figures these drawings show.

import type { SessionRecord } from '../engine/pomodoro';
import { cleanTopic, topicKey } from '../study/subjects';
import { addDays, startOfDay } from './day';
import { mondayFirst } from './range';
import { shareOut } from './subjects';

export interface YearDay {
  day: number;
  focusedMs: number;
  /** The subject with the most time that day; undefined when that is focus with no subject. */
  subjectId?: string;
}

/** Every day from the first one with focus in `year` to its end, or to today while it runs. */
export function yearDays(sessions: SessionRecord[], year: number, now: number): YearDay[] {
  const perDay = new Map<number, Map<string | undefined, number>>();
  for (const s of focusOf(sessions, year, now)) {
    const day = startOfDay(s.startedAt);
    const subjects = perDay.get(day) ?? new Map<string | undefined, number>();
    subjects.set(s.subjectId, (subjects.get(s.subjectId) ?? 0) + s.actualMs);
    perDay.set(day, subjects);
  }
  if (!perDay.size) return [];
  const last = Math.min(startOfDay(now), new Date(year, 11, 31).getTime());
  const days: YearDay[] = [];
  for (let day = Math.min(...perDay.keys()); day <= last; day = addDays(day, 1)) {
    const subjects = [...(perDay.get(day) ?? [])].sort((a, b) => b[1] - a[1]);
    days.push({ day, focusedMs: subjects.reduce((sum, [, ms]) => sum + ms, 0), ...(subjects[0]?.[0] && { subjectId: subjects[0][0] }) });
  }
  return days;
}

/** The same days seven at a time, for a drawing too small for each. A week's subject is the one that led its days longest. */
export function yearWeeks(days: YearDay[]): YearDay[] {
  const weeks: YearDay[] = [];
  for (let i = 0; i < days.length; i += 7) {
    const week = days.slice(i, i + 7);
    const led = new Map<string | undefined, number>();
    for (const d of week) led.set(d.subjectId, (led.get(d.subjectId) ?? 0) + d.focusedMs);
    const [subjectId] = [...led].sort((a, b) => b[1] - a[1])[0]!;
    weeks.push({ day: week[0]!.day, focusedMs: week.reduce((sum, d) => sum + d.focusedMs, 0), ...(subjectId && { subjectId }) });
  }
  return weeks;
}

export interface YearShape {
  days: YearDay[];
  /** Completed epochs of the topic studied most, in step with `days`. */
  topicDays: number[];
  /** Focus by weekday (Monday first) and the hour it started in, as the golden hour is picked. */
  week: number[][];
  /** Focus and the days with any, for each of the twelve months. */
  months: { focusedMs: number; days: number }[];
  /** The biggest day's sessions in order, as they lay on the clock. */
  bigDay: { startedAt: number; endedAt: number }[];
}

export function yearShape(sessions: SessionRecord[], year: number, now: number, topic?: { subjectId: string; topic: string }): YearShape {
  const focus = focusOf(sessions, year, now);
  const days = yearDays(sessions, year, now);
  const week = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const topics = new Map<number, number>();
  for (const s of focus) {
    const at = new Date(s.startedAt);
    week[mondayFirst(at.getDay())]![at.getHours()]! += s.actualMs;
    const named = cleanTopic(s.topic);
    if (topic && s.completed && named && s.subjectId === topic.subjectId && topicKey(named) === topicKey(topic.topic)) {
      const day = startOfDay(s.startedAt);
      topics.set(day, (topics.get(day) ?? 0) + 1);
    }
  }
  const months = Array.from({ length: 12 }, () => ({ focusedMs: 0, days: 0 }));
  for (const d of days) {
    if (!d.focusedMs) continue;
    const m = months[new Date(d.day).getMonth()]!;
    m.focusedMs += d.focusedMs;
    m.days += 1;
  }
  const big = days.reduce<YearDay | undefined>((best, d) => (d.focusedMs > (best?.focusedMs ?? 0) ? d : best), undefined);
  return {
    days,
    topicDays: days.map((d) => topics.get(d.day) ?? 0),
    week,
    months,
    bigDay: focus
      .filter((s) => startOfDay(s.startedAt) === big?.day)
      .map((s) => ({ startedAt: s.startedAt, endedAt: s.endedAt }))
      .sort((a, b) => a.startedAt - b.startedAt),
  };
}

/** Values summed by seven once there are more than `most`, so a year still fits across a phone. */
export function spread(values: number[], most = 110): { values: number[]; weekly: boolean } {
  if (values.length <= most) return { values, weekly: false };
  const weeks: number[] = [];
  values.forEach((v, i) => (weeks[Math.floor(i / 7)] = (weeks[Math.floor(i / 7)] ?? 0) + v));
  return { values: weeks, weekly: true };
}

/** Whole hours, rounded, and how many of them went to each of `parts`. */
export function hoursOf(focusedMs: number, parts: number[]): { hours: number; each: number[] } {
  const hours = Math.round(focusedMs / 3_600_000);
  return { hours, each: shareOut(parts, hours) };
}

function focusOf(sessions: SessionRecord[], year: number, now: number): SessionRecord[] {
  return sessions.filter((s) => s.phase === 'focus' && s.startedAt <= now && new Date(s.startedAt).getFullYear() === year);
}
