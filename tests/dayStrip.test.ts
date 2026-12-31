import { describe, expect, it } from 'vitest';
import { spanAt } from '../src/ui/DayStrip';

const spans = [
  { startedAt: 100, endedAt: 200 },
  { startedAt: 200, endedAt: 210 },
  { startedAt: 300, endedAt: 301 },
];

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
