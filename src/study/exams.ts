// Exam dates: one optional date per subject. The Timer counts down to the
// nearest ones with the focus time put toward each since its date was set,
// and the plan editor offers those subjects first. Nothing is chosen for
// you. A date clears itself once its day has passed.

import type { SessionRecord } from '../engine/pomodoro';
import { startOfDay } from '../stats/day';
import { dayKey } from './plans';
import { activeSubjects, type Subject } from './subjects';

/** Days to go this close or closer, and the countdown is set in full white. */
export const SOON_DAYS = 7;

/** Calendar days from the day of `now` to `day` (YYYY-MM-DD): 0 on the day itself. */
export function daysUntil(day: string, now: number): number {
  const noon = (key: string) => new Date(`${key}T12:00:00`).getTime();
  return Math.round((noon(day) - noon(dayKey(now))) / 86_400_000);
}

export interface UpcomingExam {
  subject: Subject;
  day: string;
  daysLeft: number;
  /** The start of the day the date was set: focus time toward the exam counts from here. */
  since: number;
}

/** Exams on active subjects from today on, nearest first. */
export function upcomingExams(subjects: Subject[], now: number): UpcomingExam[] {
  const today = dayKey(now);
  const list: UpcomingExam[] = [];
  for (const subject of activeSubjects(subjects)) {
    const exam = subject.exam;
    if (!exam || exam.day < today) continue;
    list.push({ subject, day: exam.day, daysLeft: daysUntil(exam.day, now), since: startOfDay(Math.min(exam.setAt, now)) });
  }
  return list.sort((a, b) => a.day.localeCompare(b.day));
}

/** Focus time on a subject from `since` on, stopped-early sessions included. */
export function focusSince(sessions: SessionRecord[], subjectId: string, since: number): number {
  let total = 0;
  for (const s of sessions) if (s.phase === 'focus' && s.subjectId === subjectId && s.startedAt >= since) total += s.actualMs;
  return total;
}

/** Subjects whose exam day has passed, with the date cleared (archived ones too). */
export function pastExams(subjects: Subject[], now: number): Subject[] {
  const today = dayKey(now);
  return subjects
    .filter((s) => s.exam && s.exam.day < today)
    .map((s) => {
      const next = { ...s };
      delete next.exam;
      return next;
    });
}

/** Subjects for a picker, those with the nearest exams first, the rest in their usual order. */
export function byNearestExam(subjects: Subject[], now: number): Subject[] {
  const today = dayKey(now);
  const when = (s: Subject) => (s.exam && s.exam.day >= today ? s.exam.day : undefined);
  // Sort is stable, so subjects without an exam keep the order they came in.
  return [...subjects].sort((a, b) => {
    const x = when(a);
    const y = when(b);
    return x === y ? 0 : x === undefined ? 1 : y === undefined ? -1 : x < y ? -1 : 1;
  });
}
