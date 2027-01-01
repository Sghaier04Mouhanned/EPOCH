import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../src/engine/pomodoro';
import { dailyBySubject, planVsReality, shareOut, timeBySubject } from '../src/stats/subjects';
import type { DayPlan } from '../src/study/plans';

const MIN = 60_000;
const at = (d: number, h = 10) => new Date(2026, 11, d, h).getTime();

function focus(d: number, subjectId?: string, topic?: string, minutes = 25, completed = true): SessionRecord {
  const s: SessionRecord = {
    phase: 'focus',
    startedAt: at(d),
    endedAt: at(d) + minutes * MIN,
    plannedMs: 25 * MIN,
    actualMs: minutes * MIN,
    completed,
  };
  if (subjectId) s.subjectId = subjectId;
  if (topic) s.topic = topic;
  return s;
}

describe('timeBySubject', () => {
  it('sums time and completed epochs per subject, most first, untagged last', () => {
    const rows = timeBySubject([
      focus(1, 'm', 'Integrals'),
      focus(1, 'm', 'integrals'),
      focus(2, 'm', 'Limits', 10, false),
      focus(2, 'p'),
      focus(3),
      focus(3),
      focus(3),
    ]);
    expect(rows.map((r) => [r.subjectId ?? 'none', r.focusedMs / MIN, r.epochs])).toEqual([
      ['m', 60, 2],
      ['p', 25, 1],
      ['none', 75, 3],
    ]);
    expect(rows[0]!.topics).toEqual([
      { topic: 'Integrals', focusedMs: 50 * MIN },
      { topic: 'Limits', focusedMs: 10 * MIN },
    ]);
  });

  it('ignores breaks and is empty with no sessions', () => {
    const brk: SessionRecord = { ...focus(1, 'm'), phase: 'shortBreak' };
    expect(timeBySubject([brk])).toEqual([]);
  });
});

describe('timeBySubject with a session on the timer', () => {
  it('counts its time under its subject and topic, but not as an epoch', () => {
    const rows = timeBySubject([focus(1, 'm', 'Limits')], { subjectId: 'm', topic: 'limits', focusedMs: 5 * MIN });
    expect(rows).toEqual([{ subjectId: 'm', focusedMs: 30 * MIN, epochs: 1, topics: [{ topic: 'Limits', focusedMs: 30 * MIN }] }]);
    expect(timeBySubject([], { focusedMs: 0 })).toEqual([]);
    expect(timeBySubject([], { focusedMs: MIN })).toEqual([{ focusedMs: MIN, epochs: 0, topics: [] }]);
  });
});

describe('shareOut', () => {
  it('rounds so the parts add up to the whole, the largest remainders first', () => {
    expect(shareOut([1, 1, 1], 100)).toEqual([34, 33, 33]);
    expect(shareOut([20.6, 19.7, 9.9, 8.8], 59)).toEqual([20, 20, 10, 9]);
    expect(shareOut([5, 0, 95], 100)).toEqual([5, 0, 95]);
  });

  it('is all zeros when there is nothing to share', () => {
    expect(shareOut([0, 0], 100)).toEqual([0, 0]);
    expect(shareOut([], 100)).toEqual([]);
  });
});

describe('planVsReality', () => {
  const plans: DayPlan[] = [
    { day: '2026-12-01', items: [{ id: 'a', subjectId: 'm', epochs: 2 }, { id: 'b', subjectId: 'p', epochs: 1 }] },
    { day: '2026-12-02', items: [{ id: 'c', subjectId: 'm', topic: 'Limits', epochs: 3 }] },
    { day: '2026-12-03', items: [] },
  ];

  it('totals planned and achieved epochs, per subject and overall', () => {
    const sessions = [focus(1, 'm'), focus(1, 'm'), focus(1, 'm'), focus(1, 'p'), focus(2, 'm', 'Limits'), focus(4, 'm')];
    const r = planVsReality(plans, sessions);
    expect(r).toMatchObject({ days: 2, daysDone: 1, planned: 6, achieved: 4 });
    expect(r.bySubject).toEqual([
      { subjectId: 'm', planned: 5, achieved: 3, done: 4 },
      { subjectId: 'p', planned: 1, achieved: 1, done: 1 },
    ]);
  });

  it('is all zeros with no plans', () => {
    expect(planVsReality([], [focus(1, 'm')])).toEqual({ days: 0, daysDone: 0, planned: 0, achieved: 0, bySubject: [] });
  });
});

describe('dailyBySubject', () => {
  const day = (d: number) => new Date(2026, 11, d).getTime();
  const show = (days: ReturnType<typeof dailyBySubject>) => days.map((parts) => parts.map((p) => [p.subjectId ?? 'none', p.focusedMs / MIN]));

  it('splits each day, in one order throughout, with no subject last', () => {
    const sessions = [focus(1), focus(1, 'p'), focus(2, 'm'), focus(2, 'p', undefined, 10), focus(3, 'm'), focus(3, 'm'), focus(9, 'p')];
    const brk: SessionRecord = { ...focus(2, 'm'), phase: 'longBreak' };
    expect(show(dailyBySubject([...sessions, brk], [day(1), day(2), day(3), day(4)]))).toEqual([
      [['p', 25], ['none', 25]],
      [['m', 25], ['p', 10]],
      [['m', 50]],
      [],
    ]);
  });

  it('counts the session on the timer now toward the last day', () => {
    const days = [day(1), day(2)];
    expect(show(dailyBySubject([focus(1, 'm'), focus(2, 'm')], days, { subjectId: 'p', focusedMs: 5 * MIN }))).toEqual([[['m', 25]], [['m', 25], ['p', 5]]]);
    expect(show(dailyBySubject([focus(1, 'm')], days, { focusedMs: 0 }))).toEqual([[['m', 25]], []]);
  });
});
