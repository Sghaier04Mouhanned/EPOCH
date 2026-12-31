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

export interface ExamRunBar {
  focusedMs: number;
  /** Still to come. */
  ahead: boolean;
}

export interface ExamRun {
  /** From the day the date was set up to the day before the exam. */
  bars: ExamRunBar[];
  /** 1, or a multiple of 7 when the run is too long for a bar a day. */
  daysPerBar: number;
  /** Days with focus time on the subject, of the days so far (today included). */
  studiedDays: number;
  daysSoFar: number;
}

const DAY = 86_400_000;
/** Eight weeks: more bars than this would be too thin to read. */
const MAX_RUN_BARS = 56;

/** The run-up to an exam: focus time on its subject day by day, or week by week when it is long. */
export function examRun(sessions: SessionRecord[], exam: UpcomingExam, now: number): ExamRun {
  // Days are counted by rounding, so a 23 or 25 hour day still counts as one.
  const index = (t: number) => Math.round((startOfDay(t) - exam.since) / DAY);
  const total = Math.max(0, index(new Date(`${exam.day}T12:00:00`).getTime()));
  const today = index(now);
  const daysPerBar = total <= MAX_RUN_BARS ? 1 : 7 * Math.ceil(total / 7 / MAX_RUN_BARS);
  const bars: ExamRunBar[] = Array.from({ length: Math.ceil(total / daysPerBar) }, (_, i) => ({ focusedMs: 0, ahead: i * daysPerBar > today }));
  const studied = new Set<number>();
  for (const s of sessions) {
    if (s.phase !== 'focus' || s.subjectId !== exam.subject.id || s.startedAt < exam.since || s.actualMs <= 0) continue;
    const day = index(s.startedAt);
    studied.add(day);
    const bar = bars[Math.floor(day / daysPerBar)];
    if (bar) bar.focusedMs += s.actualMs;
  }
  return { bars, daysPerBar, studiedDays: studied.size, daysSoFar: today + 1 };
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
