import { describe, expect, it } from 'vitest';
import { axisRange, spanAt } from '../src/ui/DayStrip';

const spans = [
  { startedAt: 100, endedAt: 200 },
  { startedAt: 200, endedAt: 210 },
  { startedAt: 300, endedAt: 301 },
];

describe('the timeline window', () => {
  const HOUR = 3_600_000;
  const session = (startedAt: number, endedAt: number) => ({ phase: 'focus' as const, startedAt, endedAt, plannedMs: 1, actualMs: 1, completed: true });

  it('runs in whole hours around the sessions and now, six hours at least', () => {
    expect(axisRange([session(9.2 * HOUR, 9.6 * HOUR)], 16.5 * HOUR, undefined, 0)).toEqual({ from: 9 * HOUR, to: 17 * HOUR });
    expect(axisRange([], 10.5 * HOUR, undefined, 0)).toEqual({ from: 10 * HOUR, to: 16 * HOUR });
    expect(axisRange([], 23.5 * HOUR, undefined, 0)).toEqual({ from: 18 * HOUR, to: 24 * HOUR });
  });

  it('keeps whole local hours where midnight falls on a half hour (India)', () => {
    const midnight = 1000 * HOUR + HOUR / 2;
    const { from, to } = axisRange([session(midnight + 9.2 * HOUR, midnight + 9.6 * HOUR)], midnight + 16.5 * HOUR, undefined, midnight);
    expect([(from - midnight) / HOUR, (to - midnight) / HOUR]).toEqual([9, 17]);
  });
});

describe('reading the timeline', () => {
  it('names the session at a time, and nothing in a gap', () => {
    expect([150, 205, 250, 50].map((t) => spanAt(spans, t, 5))).toEqual([0, 1, -1, -1]);
  });

  it('reaches a sliver of a session from just beside it, the nearer one first', () => {
    expect(spanAt(spans, 297, 5)).toBe(2);
    expect(spanAt(spans, 297, 2)).toBe(-1);
    expect(spanAt([{ startedAt: 0, endedAt: 10 }, { startedAt: 14, endedAt: 20 }], 13, 5)).toBe(1);
  });
});
