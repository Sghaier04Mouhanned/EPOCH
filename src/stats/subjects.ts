// Time per subject and topic, and plans against what was done. Pure, like the
// rest of src/stats: every figure comes from the session and plan lists.

import type { SessionRecord } from '../engine/pomodoro';
import { startOfDay, type LiveFocus } from './day';
import { dayKey, planProgress, type DayPlan } from '../study/plans';
import { cleanTopic, topicKey } from '../study/subjects';

export interface TopicTime {
  topic: string;
  focusedMs: number;
}

export interface SubjectTime {
  /** undefined collects focus with no subject. */
  subjectId?: string;
  focusedMs: number;
  /** Completed epochs. */
  epochs: number;
  /** Named topics, most time first; time with no topic is left out. */
  topics: TopicTime[];
}

/**
 * Focus time per subject, most time first, with each subject's topics.
 * Untagged focus comes last. `live` is the focus session on the timer now:
 * its time counts, but it is no epoch yet.
 */
export function timeBySubject(sessions: SessionRecord[], live?: LiveFocus): SubjectTime[] {
  const bySubject = new Map<string | undefined, { focusedMs: number; epochs: number; topics: Map<string, TopicTime> }>();
  const add = (subjectId: string | undefined, named: string | undefined, ms: number, epochs: number) => {
    const entry = bySubject.get(subjectId) ?? { focusedMs: 0, epochs: 0, topics: new Map() };
    entry.focusedMs += ms;
    entry.epochs += epochs;
    const topic = cleanTopic(named);
    if (topic) {
      const key = topicKey(topic);
      const t = entry.topics.get(key) ?? { topic, focusedMs: 0 };
      t.focusedMs += ms;
      entry.topics.set(key, t);
    }
    bySubject.set(subjectId, entry);
  };
  for (const s of sessions) if (s.phase === 'focus') add(s.subjectId, s.topic, s.actualMs, s.completed ? 1 : 0);
  if (live && live.focusedMs > 0) add(live.subjectId, live.topic, live.focusedMs, 0);
  return [...bySubject.entries()]
    .map(([subjectId, e]) => {
      const out: SubjectTime = {
        focusedMs: e.focusedMs,
        epochs: e.epochs,
        topics: [...e.topics.values()].sort((a, b) => b.focusedMs - a.focusedMs),
      };
      if (subjectId) out.subjectId = subjectId;
      return out;
    })
    .sort((a, b) => (a.subjectId ? 0 : 1) - (b.subjectId ? 0 : 1) || b.focusedMs - a.focusedMs);
}

/**
 * Whole numbers that add up to `whole`, in proportion to `parts`: each is
 * rounded down, then the ones left over go to the largest remainders. So
 * rows shown in minutes or per cent add up to the total shown beside them.
 */
export function shareOut(parts: number[], whole: number): number[] {
  const sum = parts.reduce((a, b) => a + b, 0);
  if (sum <= 0) return parts.map(() => 0);
  const exact = parts.map((p) => (p / sum) * whole);
  const out = exact.map(Math.floor);
  const left = whole - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - out[i]!, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order.slice(0, left)) out[i]! += 1;
  return out;
}

export interface DayPart {
  /** undefined is focus with no subject. */
  subjectId?: string;
  focusedMs: number;
}

/**
 * Each day's focus time split by subject, for the days given by their start.
 * The parts keep one order on every day (most time over all of them first,
 * no subject last), so a subject can be followed across. `live` is the focus
 * session on the timer now; it counts on the last day.
 */
export function dailyBySubject(sessions: SessionRecord[], days: number[], live?: DayPart): DayPart[][] {
  const byDay = new Map(days.map((day) => [day, new Map<string | undefined, number>()]));
  const totals = new Map<string | undefined, number>();
  const add = (day: number | undefined, id: string | undefined, ms: number) => {
    const parts = day === undefined ? undefined : byDay.get(day);
    if (!parts || ms <= 0) return;
    parts.set(id, (parts.get(id) ?? 0) + ms);
    totals.set(id, (totals.get(id) ?? 0) + ms);
  };
  for (const s of sessions) if (s.phase === 'focus') add(startOfDay(s.startedAt), s.subjectId, s.actualMs);
  if (live) add(days.at(-1), live.subjectId, live.focusedMs);

  const order = [...totals.keys()].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || totals.get(b)! - totals.get(a)!);
  return days.map((day) =>
    order.flatMap((subjectId) => {
      const focusedMs = byDay.get(day)!.get(subjectId);
      return focusedMs === undefined ? [] : [subjectId ? { subjectId, focusedMs } : { focusedMs }];
    }),
  );
}

export interface SubjectPlan {
  subjectId: string;
  planned: number;
  /** Completed epochs counted toward the plan, each row capped at its target. */
  achieved: number;
  /** All completed epochs of the subject on planned days, over target included. */
  done: number;
}

export interface PlanReality {
  /** Days with a plan. */
  days: number;
  /** Days where every row reached its target. */
  daysDone: number;
  planned: number;
  achieved: number;
  bySubject: SubjectPlan[];
}

/**
 * Plans against what was done, day by day, using the same matching as the
 * Timer screen's plan panel. Only days with a plan count; a day still in
 * progress counts as far as it has got.
 */
export function planVsReality(plans: DayPlan[], sessions: SessionRecord[]): PlanReality {
  const byDay = new Map<string, SessionRecord[]>();
  for (const s of sessions) {
    const day = dayKey(s.startedAt);
    const list = byDay.get(day) ?? [];
    list.push(s);
    byDay.set(day, list);
  }

  const subjects = new Map<string, SubjectPlan>();
  let planned = 0;
  let achieved = 0;
  let daysDone = 0;
  for (const plan of plans) {
    if (!plan.items.length) continue;
    const progress = planProgress(plan, byDay.get(plan.day) ?? []);
    planned += progress.planned;
    achieved += progress.achieved;
    if (plan.items.every((i) => (progress.done[i.id] ?? 0) >= i.epochs)) daysDone += 1;
    for (const item of plan.items) {
      const entry = subjects.get(item.subjectId) ?? { subjectId: item.subjectId, planned: 0, achieved: 0, done: 0 };
      const done = progress.done[item.id] ?? 0;
      entry.planned += item.epochs;
      entry.achieved += Math.min(done, item.epochs);
      entry.done += done;
      subjects.set(item.subjectId, entry);
    }
  }
  return {
    days: plans.filter((p) => p.items.length).length,
    daysDone,
    planned,
    achieved,
    bySubject: [...subjects.values()].sort((a, b) => b.planned - a.planned),
  };
}
