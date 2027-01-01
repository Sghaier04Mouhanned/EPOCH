import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../src/engine/pomodoro';
import { hoursOf, spread, yearDays, yearShape, yearWeeks } from '../src/stats/year';

const MIN = 60_000;
const at = (m: number, d: number, h: number, y = 2026) => new Date(y, m, d, h).getTime();
const focus = (startedAt: number, min: number, subjectId?: string, topic?: string, completed = true): SessionRecord => ({
  phase: 'focus',
  startedAt,
  endedAt: startedAt + min * MIN,
  plannedMs: 25 * MIN,
  actualMs: min * MIN,
  completed,
  ...(subjectId && { subjectId }),
  ...(topic && { topic }),
});

const sessions = [
  focus(at(11, 30, 9, 2025), 25, 'old'),
  focus(at(9, 20, 9), 25, 'math', 'Limits'),
  focus(at(9, 20, 11), 50, 'art'),
  focus(at(9, 23, 9), 25, 'math', ' limits '),
  focus(at(9, 23, 10), 25, 'math', 'Limits', false),
  focus(at(9, 23, 14), 60),
  focus(at(10, 2, 20), 25, 'math', 'Series'),
  focus(at(0, 1, 9, 2027), 25, 'math', 'Limits'),
];
const JAN = at(0, 5, 12, 2027);

describe('the year, drawn', () => {
  it('runs from the first day with focus to the end of the year, or to today', () => {
    const days = yearDays(sessions, 2026, JAN);
    expect(days[0]!.day).toBe(at(9, 20, 0));
    expect(days.at(-1)!.day).toBe(at(11, 31, 0));
    expect(days).toHaveLength(73); // across the end of summer time
    expect(yearDays(sessions, 2026, at(9, 23, 23)).map((d) => d.focusedMs / MIN)).toEqual([75, 0, 0, 110]);
    expect(yearDays(sessions, 2024, JAN)).toEqual([]);
  });

  it('gives each day the subject it went to most, or none', () => {
    const days = yearDays(sessions, 2026, at(9, 23, 23));
    expect(days[0]!.subjectId).toBe('art');
    expect(days[1]).not.toHaveProperty('subjectId');
    expect(days[3]).not.toHaveProperty('subjectId');
  });

  it('counts the days a topic came back, however it was typed', () => {
    const shape = yearShape(sessions, 2026, at(9, 23, 23), { subjectId: 'math', topic: 'Limits' });
    expect(shape.topicDays).toEqual([1, 0, 0, 1]);
  });

  it('adds up to the same total by month and by hour of the week', () => {
    const shape = yearShape(sessions, 2026, JAN);
    const total = shape.days.reduce((sum, d) => sum + d.focusedMs, 0);
    expect(shape.months.reduce((sum, m) => sum + m.focusedMs, 0)).toBe(total);
    expect(shape.week.flat().reduce((a, b) => a + b)).toBe(total);
    expect(shape.months[9]).toEqual({ focusedMs: 185 * MIN, days: 2 });
    expect(shape.bigDay.map((s) => new Date(s.startedAt).getHours())).toEqual([9, 10, 14]);
  });

  it('sums by the week when there are too many days to draw', () => {
    expect(spread([1, 2, 3])).toEqual({ values: [1, 2, 3], weekly: false });
    const year = spread(new Array<number>(365).fill(1));
    expect(year.weekly).toBe(true);
    expect(year.values).toHaveLength(53);
    expect(year.values.reduce((a, b) => a + b)).toBe(365);
  });

  it('shares whole hours out so they add up', () => {
    const { hours, each } = hoursOf(600 * MIN, [200 * MIN, 200 * MIN, 200 * MIN]);
    expect(hours).toBe(10);
    expect(each.reduce((a, b) => a + b)).toBe(10);
  });

  it('weeks add their days up and keep the subject that led them longest', () => {
    const days = Array.from({ length: 9 }, (_, i) => ({ day: i, focusedMs: 10 + i, ...(i > 2 && { subjectId: i > 5 ? 'b' : 'a' }) }));
    const weeks = yearWeeks(days);
    expect(weeks).toEqual([
      { day: 0, focusedMs: 91, subjectId: 'a' },
      { day: 7, focusedMs: 35, subjectId: 'b' },
    ]);
    expect(yearWeeks([])).toEqual([]);
  });
});
