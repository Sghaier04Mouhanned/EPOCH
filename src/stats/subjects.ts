// Time per subject and topic, and plans against what was done. Pure, like the
// rest of src/stats: every figure comes from the session and plan lists.

import type { SessionRecord } from '../engine/pomodoro';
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

/** Focus time per subject, most time first, with each subject's topics. Untagged focus comes last. */
export function timeBySubject(sessions: SessionRecord[]): SubjectTime[] {
  const bySubject = new Map<string | undefined, { focusedMs: number; epochs: number; topics: Map<string, TopicTime> }>();
  for (const s of sessions) {
    if (s.phase !== 'focus') continue;
    const entry = bySubject.get(s.subjectId) ?? { focusedMs: 0, epochs: 0, topics: new Map() };
    entry.focusedMs += s.actualMs;
    if (s.completed) entry.epochs += 1;
    const topic = cleanTopic(s.topic);
    if (topic) {
      const key = topicKey(topic);
      const t = entry.topics.get(key) ?? { topic, focusedMs: 0 };
      t.focusedMs += s.actualMs;
      entry.topics.set(key, t);
    }
    bySubject.set(s.subjectId, entry);
  }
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
