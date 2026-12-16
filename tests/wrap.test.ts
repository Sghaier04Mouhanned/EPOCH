import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../src/engine/pomodoro';
import type { DayPlan } from '../src/study/plans';
import type { Subject } from '../src/study/subjects';
import { choosePersonality, computeWrap, MIN_WRAP_EPOCHS, wrapYear, type PersonalityInputs } from '../src/stats/wrap';

const MIN = 60_000;
const HOUR = 60 * MIN;

function focus(m: number, d: number, h: number, subjectId?: string, topic?: string, completed = true): SessionRecord {
  const startedAt = new Date(2026, m - 1, d, h).getTime();
  const s: SessionRecord = { phase: 'focus', startedAt, endedAt: startedAt + 25 * MIN, plannedMs: 25 * MIN, actualMs: 25 * MIN, completed };
  if (subjectId) s.subjectId = subjectId;
  if (topic) s.topic = topic;
  return s;
}

const subjects: Subject[] = [
  { id: 'm', name: 'Math', colour: 0, archived: false, createdAt: new Date(2026, 0, 2).getTime() },
  { id: 'p', name: 'Physics', colour: 3, archived: false, createdAt: new Date(2025, 5, 1).getTime() },
];

describe('wrapYear', () => {
  it('opens on 27 December, stays through January, and is closed the rest of the year', () => {
    expect(wrapYear(new Date(2026, 11, 8).getTime())).toBeUndefined();
    expect(wrapYear(new Date(2026, 11, 26, 23, 59).getTime())).toBeUndefined();
    expect(wrapYear(new Date(2026, 11, 27).getTime())).toBe(2026);
    expect(wrapYear(new Date(2026, 11, 31, 23, 59).getTime())).toBe(2026);
    expect(wrapYear(new Date(2027, 0, 20).getTime())).toBe(2026);
    expect(wrapYear(new Date(2026, 6, 1).getTime())).toBeUndefined();
  });
});

describe('computeWrap', () => {
  const now = new Date(2026, 11, 8, 20).getTime();

  it('needs enough completed epochs', () => {
    const few = Array.from({ length: MIN_WRAP_EPOCHS - 1 }, (_, i) => focus(3, 1 + i, 9));
    expect(computeWrap(few, [], subjects, 2026, now)).toBeUndefined();
  });

  // March: 10 Math epochs (6 on Integrals) over 5 days. November: 12 Physics epochs over 3 days, plus 2 untagged.
  const march = Array.from({ length: 10 }, (_, i) => focus(3, 2 + Math.floor(i / 2), 9 + (i % 2), 'm', i < 6 ? 'Integrals' : 'Limits'));
  const november = Array.from({ length: 12 }, (_, i) => focus(11, 10 + Math.floor(i / 4), 14 + (i % 4), 'p', 'Optics'));
  const untagged = [focus(11, 12, 18), focus(11, 12, 19)];
  const lastYear = focus(3, 1, 9, 'm'); // 2026 sessions only: this one is shifted below
  lastYear.startedAt = new Date(2025, 11, 31, 9).getTime();
  const plans: DayPlan[] = [
    { day: '2026-11-10', items: [{ id: 'a', subjectId: 'p', epochs: 5 }] },
    { day: '2025-12-31', items: [{ id: 'b', subjectId: 'm', epochs: 3 }] },
  ];
  const wrap = computeWrap([...march, ...november, ...untagged, lastYear], plans, subjects, 2026, now)!;

  it('totals the year only', () => {
    expect(wrap).toMatchObject({ year: 2026, partial: true, epochs: 24, focusedMs: 24 * 25 * MIN, activeDays: 8 });
    // From the first epoch (2 March) to today (8 December).
    expect(wrap.firstDay).toBe(new Date(2026, 2, 2).getTime());
    expect(wrap.daysElapsed).toBe(282);
  });

  it('ranks subjects and finds the top topic', () => {
    expect(wrap.subjects.map((s) => [s.subjectId, s.epochs])).toEqual([
      ['p', 12],
      ['m', 10],
    ]);
    expect(wrap.topTopic).toMatchObject({ subjectId: 'p', topic: 'Optics', epochs: 12 });
  });

  it('finds the golden hour, the biggest day, the busiest month and the streak', () => {
    // Every November day has 4 epochs at 14-17h; March days have 2 at 9-10h.
    expect(wrap.golden.hour).toBeGreaterThanOrEqual(9);
    expect(wrap.bigDay).toEqual({ day: new Date(2026, 10, 12).getTime(), focusedMs: 6 * 25 * MIN });
    expect(wrap.busiestMonth).toEqual({ month: 10, focusedMs: 14 * 25 * MIN });
    expect(wrap.longestStreak).toBe(5);
  });

  it('compares plans made this year with what was done', () => {
    expect(wrap.plans).toMatchObject({ days: 1, planned: 5, achieved: 4 });
  });

  it('leaves growth out when the first and latest months are too close', () => {
    const close = computeWrap([...november, ...Array.from({ length: 12 }, (_, i) => focus(12, 1 + (i % 6), 9, 'p'))], [], subjects, 2026, now)!;
    expect(close.growth).toBeUndefined();
  });

  it('shows growth from the first month with focus to the latest', () => {
    expect(wrap.growth).toEqual({ fromMonth: 2, fromAverageMs: 2 * 25 * MIN, toMonth: 10, toAverageMs: Math.round((14 * 25 * MIN) / 3) });
  });

  it('counts subjects started this year and used', () => {
    expect(wrap.newSubjects).toBe(1);
  });
});

describe('choosePersonality', () => {
  const base: PersonalityInputs = { activeShare: 0.3, averagePerActiveDayMs: 2 * HOUR, earlyShare: 0.1, lateShare: 0.1, weekendShare: 0.2, subjectCount: 2 };

  it.each([
    [{ activeShare: 0.75 }, 'steady'],
    [{ averagePerActiveDayMs: 4.5 * HOUR }, 'marathoner'],
    [{ earlyShare: 0.45 }, 'earlyBird'],
    [{ lateShare: 0.35 }, 'nightOwl'],
    [{ weekendShare: 0.5 }, 'weekendWarrior'],
    [{ subjectCount: 6 }, 'explorer'],
    [{}, 'focused'],
  ] as const)('%o makes %s', (patch, expected) => {
    expect(choosePersonality({ ...base, ...patch })).toBe(expected);
  });

  it('puts the strongest habit first', () => {
    expect(choosePersonality({ ...base, activeShare: 0.8, earlyShare: 0.9 })).toBe('steady');
  });
});
