// A day's plan: which subjects (and topics) to cover, and for how many epochs.
// Progress is counted from that day's completed focus sessions, by subject and
// topic. Nothing here moves the timer: the person chooses what to study.

import type { SessionRecord, StudyTarget } from '../engine/pomodoro';
import { isRecord } from '../storage/kv';
import { cleanTopic, topicKey } from './subjects';

export interface PlanItem {
  id: string;
  subjectId: string;
  topic?: string;
  epochs: number;
}

export interface DayPlan {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  items: PlanItem[];
}

export const MAX_EPOCHS = 12;
export const MAX_ITEMS = 12;

/** The local calendar day of a moment, as YYYY-MM-DD (sorts and compares as text). */
export function dayKey(t: number): string {
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function isPlanItem(x: unknown): x is PlanItem {
  return (
    isRecord(x) &&
    typeof x.id === 'string' &&
    x.id.length > 0 &&
    x.id.length <= 64 &&
    typeof x.subjectId === 'string' &&
    x.subjectId.length > 0 &&
    (x.topic === undefined || (typeof x.topic === 'string' && cleanTopic(x.topic) === x.topic)) &&
    Number.isInteger(x.epochs) &&
    (x.epochs as number) >= 1 &&
    (x.epochs as number) <= MAX_EPOCHS
  );
}

export function isDayPlan(x: unknown): x is DayPlan {
  return (
    isRecord(x) &&
    typeof x.day === 'string' &&
    DAY.test(x.day) &&
    Array.isArray(x.items) &&
    x.items.length <= MAX_ITEMS &&
    x.items.every(isPlanItem)
  );
}

export interface PlanProgress {
  /** Completed epochs counted toward each plan item, by item id. */
  done: Record<string, number>;
  planned: number;
  /** Completed epochs that count toward the plan (each item capped at its target). */
  achieved: number;
  /** Completed focus epochs that day with no matching plan item. */
  unplanned: number;
}

/**
 * Count a day's completed focus sessions against its plan. A session counts
 * toward the item with its subject and topic; if there is none, toward the
 * subject's item with no topic; otherwise it is unplanned. When a subject has
 * two items with the same topic, the first one fills before the second.
 */
export function planProgress(plan: DayPlan | undefined, sessions: SessionRecord[]): PlanProgress {
  const items = plan?.items ?? [];
  const done: Record<string, number> = Object.fromEntries(items.map((i) => [i.id, 0]));
  let unplanned = 0;

  for (const s of sessions) {
    if (s.phase !== 'focus' || !s.completed) continue;
    const candidates = s.subjectId
      ? [
          ...items.filter((i) => i.subjectId === s.subjectId && topicKey(i.topic) === topicKey(s.topic)),
          ...items.filter((i) => i.subjectId === s.subjectId && !i.topic && topicKey(s.topic) !== ''),
        ]
      : [];
    const open = candidates.find((i) => done[i.id]! < i.epochs) ?? candidates[0];
    if (open) done[open.id]! += 1;
    else unplanned += 1;
  }

  const planned = items.reduce((sum, i) => sum + i.epochs, 0);
  const achieved = items.reduce((sum, i) => sum + Math.min(done[i.id]!, i.epochs), 0);
  return { done, planned, achieved, unplanned };
}

/** The plan row for what is being studied: the same subject and topic. */
export function itemFor(plan: DayPlan | undefined, target: StudyTarget | undefined): PlanItem | undefined {
  if (!target) return undefined;
  return plan?.items.find((i) => i.subjectId === target.subjectId && topicKey(i.topic) === topicKey(target.topic));
}

/** Whether a row has reached its target today. */
export const isItemDone = (item: PlanItem, progress: PlanProgress) => (progress.done[item.id] ?? 0) >= item.epochs;

/**
 * The row to suggest next: the first one, in plan order, still short of its
 * target, other than the one being studied. Only a suggestion: nothing
 * switches until the person picks it.
 */
export function nextOpenItem(plan: DayPlan | undefined, progress: PlanProgress, current?: PlanItem): PlanItem | undefined {
  return plan?.items.find((i) => i !== current && !isItemDone(i, progress));
}

/** Topics used before for a subject, most recent first, without repeats. */
export function topicSuggestions(subjectId: string, sessions: SessionRecord[], plans: DayPlan[]): string[] {
  const seen = new Map<string, { topic: string; at: number }>();
  const offer = (topic: string | undefined, at: number) => {
    const clean = cleanTopic(topic);
    if (!clean) return;
    const key = topicKey(clean);
    const prev = seen.get(key);
    if (!prev || prev.at < at) seen.set(key, { topic: clean, at });
  };
  for (const s of sessions) if (s.subjectId === subjectId) offer(s.topic, s.startedAt);
  for (const p of plans) {
    const at = new Date(`${p.day}T12:00:00`).getTime();
    for (const i of p.items) if (i.subjectId === subjectId) offer(i.topic, at);
  }
  return [...seen.values()].sort((a, b) => b.at - a.at).map((v) => v.topic);
}
