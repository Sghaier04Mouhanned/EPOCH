import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../src/engine/pomodoro';
import { addDays, startOfDay } from '../src/stats/day';
import { statsView } from '../src/stats/view';
import { wrapEpochs } from '../src/stats/wrap';
import type { DayPlan } from '../src/study/plans';
import { tipPlace } from '../src/ui/DayColumns';
import { averageWeek, busiest } from '../src/ui/Heatmap';
import { finding, streakNote } from '../src/ui/StatsScreen';
import { firstRows } from '../src/ui/SubjectPanels';

const MIN = 60_000;
const NOW = new Date(2026, 5, 18, 16, 0).getTime(); // a Thursday
const today = startOfDay(NOW);
const NONE = { focusedMs: 0 };

const focus = (daysAgo: number, hour: number, ms: number, subjectId?: string, completed = true): SessionRecord => {
  const startedAt = addDays(today, -daysAgo) + hour * 60 * MIN;
  return { phase: 'focus', startedAt, endedAt: startedAt + ms, plannedMs: 25 * MIN, actualMs: ms, completed, ...(subjectId && { subjectId }) };
};
const view = (sessions: SessionRecord[], range = 30, picked?: string, live: Parameters<typeof statsView>[1] = NONE, plans: DayPlan[] = []) =>
  statsView({ sessions, plans }, live, NOW, range, picked);

describe('the Stats view', () => {
  const sessions = [
    focus(40, 9, 25 * MIN, 'math'),
    focus(3, 9, 25 * MIN + 40_000, 'math'),
    focus(3, 11, 25 * MIN + 40_000, 'art'),
    focus(2, 9, 10 * MIN + 30_000, 'math', false),
    focus(0, 9, 25 * MIN),
  ];

  it('gives rows whose minutes and per cent add up to the totals', () => {
    const v = view(sessions);
    expect(v.minutes.reduce((a, b) => a + b)).toBe(Math.floor(v.whole.focusedMs / MIN));
    expect(v.shares.reduce((a, b) => a + b)).toBe(100);
    expect(v.only).toBeUndefined();
    expect(v.focusedMs).toBe(v.whole.focusedMs);
  });

  it('narrows every figure to the picked subject, and keeps the whole beside it', () => {
    const v = view(sessions, 30, 'math');
    const row = v.rows.findIndex((r) => r.subjectId === 'math');
    expect(v.only).toBe('math');
    expect(v.focusedMs).toBe(v.minutes[row]! * MIN);
    expect(v.stats).toMatchObject({ completed: 1, stoppedEarly: 1, activeDays: 2 });
    expect(v.stats.previous?.focusedMs).toBe(25 * MIN);
    expect(v.whole.completed).toBe(3);
    expect(v.todayCounted).toBe(false);
  });

  it('narrows to focus with no subject too', () => {
    const v = view(sessions, 30, '');
    expect(v.only).toBe('');
    expect(v.stats.focusedMs).toBe(25 * MIN);
    expect(v.todayCounted).toBe(true);
  });

  it('shows everything when the picked subject has no time in the period', () => {
    const v = view(sessions, 30, 'gone');
    expect(v.only).toBeUndefined();
    expect(v.stats).toBe(v.whole);
  });

  it('counts the running session under its own subject only', () => {
    const live = { focusedMs: 5 * MIN, subjectId: 'art' };
    expect(view(sessions, 30, 'art', live).stats.focusedMs).toBe(30 * MIN + 40_000);
    expect(view(sessions, 30, 'math', live).stats.focusedMs).toBe(view(sessions, 30, 'math').stats.focusedMs);
  });

  it('charts from the first day there is, and a week at least', () => {
    expect(view([focus(0, 9, 25 * MIN)]).days).toHaveLength(7);
    expect(view([focus(12, 9, 25 * MIN)]).days).toHaveLength(13);
    const long = view(sessions);
    expect(long.days).toHaveLength(30);
    expect(long.parts).toHaveLength(30);
  });

  it('counts only the plans of the period', () => {
    const plan = (day: string): DayPlan => ({ day, items: [{ id: day, subjectId: 'math', epochs: 2 }] });
    const v = view(sessions, 7, undefined, NONE, [plan('2026-05-01'), plan('2026-06-15'), plan('2026-06-19')]);
    expect(v.reality).toMatchObject({ days: 1, planned: 2, achieved: 1 });
  });
});

describe('what Stats says', () => {
  const say = (s: SessionRecord[], range: number, picked?: string, name?: string) => {
    const v = view(s, range, picked);
    return finding(v.stats, v.focusedMs, range, NOW, name).replaceAll('\u00a0', ' ');
  };
  it('names the day the period leans on', () => {
    expect(say([focus(0, 9, 25 * MIN)], 30)).toBe('25 m focused in the last 30 days, all of it today');
    expect(say([focus(1, 9, 25 * MIN), focus(3, 9, 50 * MIN)], 7)).toMatch(/^1 h 15 m focused in the last 7 days, most on /);
    expect(say([focus(1, 9, 25 * MIN), focus(3, 9, 50 * MIN)], 30, undefined, 'Math')).toMatch(/^1 h 15 m of Math in the last 30 days, strongest on .+s$/);
  });
  it('says whether today is in the streak', () => {
    expect(streakNote({ currentStreak: 0, longestStreak: 0 }, false)).toBe('finish a session to start one');
    expect(streakNote({ currentStreak: 0, longestStreak: 4 }, false)).toBe('longest was 4 days');
    expect(streakNote({ currentStreak: 3, longestStreak: 4 }, false)).toBe('finish a session today to keep it');
    expect(streakNote({ currentStreak: 1, longestStreak: 1 }, true)).toBe('today counted');
    expect(streakNote({ currentStreak: 3, longestStreak: 4 }, true)).toBe('today counted, longest 4');
    expect(streakNote({ currentStreak: 4, longestStreak: 4 }, true)).toBe('today counted, your longest yet');
  });
});

describe('the parts of the charts', () => {
  it('keeps the readout inside the plot and off the column it reads', () => {
    for (const plot of [200, 274, 636, 1000]) {
      for (const n of [7, 30, 90]) {
        for (let i = 0; i < n; i += 1) {
          const { left, width } = tipPlace(plot, n, i);
          expect(left).toBeGreaterThanOrEqual(0);
          expect(left + width).toBeLessThanOrEqual(plot);
          expect(left + width <= (i * plot) / n || left >= ((i + 1) * plot) / n).toBe(true);
        }
      }
    }
  });
  it('averages each weekday over the days it came from, and finds the busiest hour', () => {
    const matrix = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    matrix[0]![9] = 100;
    matrix[2]![14] = 80;
    const weekdays = matrix.map((_, d) => ({ weekday: d, averageMs: 0, count: d === 0 ? 4 : d === 2 ? 2 : 0 }));
    const week = averageWeek({ matrix, weekdays });
    expect([week[0]![9], week[2]![14]]).toEqual([25, 40]);
    expect(busiest(week)).toEqual({ row: 2, hour: 14 });
    expect(busiest([[0, 0]])).toBeUndefined();
  });
  it('shortens a list only when that hides more than one row', () => {
    expect(firstRows([1, 2, 3, 4], 3, false)).toHaveLength(4);
    expect(firstRows([1, 2, 3, 4, 5], 3, false)).toHaveLength(3);
    expect(firstRows([1, 2, 3, 4, 5], 3, true)).toHaveLength(5);
  });
});

it('counts a year of epochs for Wrapped', () => {
  const at = (y: number, m: number, d: number) => ({ ...focus(0, 9, 25 * MIN), startedAt: new Date(y, m, d, 9).getTime() });
  expect(wrapEpochs([at(2025, 11, 31), at(2026, 0, 1), at(2026, 11, 31), at(2027, 0, 1), { ...at(2026, 3, 3), completed: false }], 2026)).toBe(2);
});
