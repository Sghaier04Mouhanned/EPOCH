// Contract with the Python Wrapped (tools/src/epoch_tools/wrap.py): both must
// compute the same year from the sample history. The expected file is written
// by `epoch-wrap fixtures/sample-backup.json --year 2026 --today 2026-10-24
// --utc --json` and checked by the Python tests too, so neither side can drift.

import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseBackup } from '../src/storage/backup';
import { computeWrap, type WrapData } from '../src/stats/wrap';

const read = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

describe('Wrapped contract with the Python report', () => {
  const expected = JSON.parse(read('sample-wrap-2026.json'));
  let wrap: WrapData;

  beforeAll(() => {
    // Read the sample's times in UTC, as the Python side does with --utc.
    process.env.TZ = 'UTC';
    const parsed = parseBackup(read('sample-backup.json'));
    if (!parsed.ok) throw new Error(parsed.error);
    // The app reads both stores in key order: sessions by start, plans by day.
    const sessions = [...parsed.sessions].sort((a, b) => a.startedAt - b.startedAt);
    const plans = [...parsed.plans].sort((a, b) => a.day.localeCompare(b.day));
    wrap = computeWrap(sessions, plans, parsed.subjects, 2026, Date.UTC(2026, 9, 24, 23, 59))!;
  });

  it('agrees on the totals and the days', () => {
    expect({
      year: wrap.year,
      partial: wrap.partial,
      focusedMs: wrap.focusedMs,
      epochs: wrap.epochs,
      activeDays: wrap.activeDays,
      daysElapsed: wrap.daysElapsed,
      firstDay: isoDay(wrap.firstDay),
      longestStreak: wrap.longestStreak,
      newSubjects: wrap.newSubjects,
    }).toEqual({
      year: expected.year,
      partial: expected.partial,
      focusedMs: expected.focusedMs,
      epochs: expected.epochs,
      activeDays: expected.activeDays,
      daysElapsed: expected.daysElapsed,
      firstDay: expected.firstDay,
      longestStreak: expected.longestStreak,
      newSubjects: expected.newSubjects,
    });
  });

  it('agrees on subjects, topics and plans', () => {
    expect(wrap.subjects).toEqual(expected.subjects);
    expect(wrap.topTopic ?? null).toEqual(expected.topTopic);
    expect(wrap.plans ?? null).toEqual(expected.plans);
  });

  it('agrees on the moments and the growth', () => {
    expect(wrap.golden).toEqual(expected.golden);
    expect({ day: isoDay(wrap.bigDay.day), focusedMs: wrap.bigDay.focusedMs }).toEqual(expected.bigDay);
    expect(wrap.busiestMonth).toEqual(expected.busiestMonth);
    expect(wrap.growth ?? null).toEqual(expected.growth);
  });

  it('agrees on the personality and the habits behind it', () => {
    expect(wrap.personality).toBe(expected.personality);
    for (const [key, value] of Object.entries(expected.habits)) {
      expect(wrap.habits[key as keyof WrapData['habits']]).toBeCloseTo(value as number, 9);
    }
  });
});
