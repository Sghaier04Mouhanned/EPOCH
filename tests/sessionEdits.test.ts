import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../src/engine/pomodoro';
import { toStored } from '../src/storage/sessions';
import { addedSession, freeStart, retarget, timeValue } from '../src/study/sessionEdits';

const MIN = 60_000;
const at = (h: number, m = 0) => new Date(2026, 11, 28, h, m).getTime();
const NOW = at(11, 5);

function session(startedAt: number, minutes: number, extra: Partial<SessionRecord> = {}) {
  return toStored({
    phase: 'focus',
    startedAt,
    endedAt: startedAt + minutes * MIN,
    plannedMs: minutes * MIN,
    actualMs: minutes * MIN,
    completed: true,
    ...extra,
  });
}

const base = { day: NOW, start: '10:15', minutes: 25, target: { subjectId: 'math', topic: ' Limits ' }, now: NOW, sessions: [] };

describe('adding a session by hand', () => {
  it('makes a finished, marked focus session on that day', () => {
    const check = addedSession(base);
    expect(check).toEqual({ ok: true, session: { ...session(at(10, 15), 25, { subjectId: 'math', topic: 'Limits' }), added: true } });
  });

  it('can be without a subject', () => {
    const check = addedSession({ ...base, target: undefined });
    expect(check.ok && check.session).not.toHaveProperty('subjectId');
  });

  it.each([
    ['no start', { start: '' }, 'time'],
    ['no length', { minutes: 0 }, 'length'],
    ['a fraction of a minute', { minutes: 2.5 }, 'length'],
    ['over three hours', { minutes: 181 }, 'length'],
    ['an end after now', { start: '10:50' }, 'future'],
    ['an end past midnight', { day: at(9) - 86_400_000, start: '23:50' }, 'nextDay'],
  ] as const)('refuses %s', (_, change, problem) => {
    expect(addedSession({ ...base, ...change })).toMatchObject({ ok: false, problem });
  });

  it('names the session it overlaps', () => {
    const clash = session(at(10, 30), 25);
    expect(addedSession({ ...base, sessions: [session(at(9), 25), clash] })).toEqual({ ok: false, problem: 'overlap', clash });
  });

  it('may touch another session end to end', () => {
    expect(addedSession({ ...base, sessions: [session(at(9, 50), 25), session(at(10, 40), 25)] }).ok).toBe(true);
  });

  it('may overlap its own old self when moved', () => {
    const old = { ...session(at(10), 25), added: true as const };
    expect(addedSession({ ...base, sessions: [old], replacing: old.id }).ok).toBe(true);
  });

  it('stays clear of a phase on the timer now', () => {
    expect(addedSession({ ...base, live: { phase: 'focus', startedAt: at(10, 30) } })).toEqual({ ok: false, problem: 'live', phase: 'focus' });
    expect(addedSession({ ...base, live: { phase: 'focus', startedAt: at(10, 40) } }).ok).toBe(true);
  });
});

describe('another subject for a session', () => {
  it('swaps the subject and topic, keeping the times', () => {
    const s = session(at(9), 25, { subjectId: 'math', topic: 'Limits' });
    expect(retarget(s, { subjectId: 'physics' })).toEqual({ ...session(at(9), 25), subjectId: 'physics' });
    expect(retarget(s, undefined)).toEqual(session(at(9), 25));
  });

  it('never gives a break a subject', () => {
    const rest = toStored({ phase: 'shortBreak', startedAt: at(9), endedAt: at(9, 5), plannedMs: 5 * MIN, actualMs: 5 * MIN, completed: true });
    expect(retarget(rest, { subjectId: 'math' })).toEqual(rest);
  });
});

describe('the start offered for a new session', () => {
  const offered = (change: Partial<Parameters<typeof freeStart>[0]> = {}) => freeStart({ day: NOW, minutes: 25, now: NOW, sessions: [], ...change });
  const earlier = at(9) - 86_400_000;

  it('is the latest free stretch before now', () => {
    expect(offered()).toBe('10:40');
    // Neither the time since 10:50 nor the gap from 10:23 to 10:30 holds 25 minutes.
    expect(offered({ sessions: [session(at(9, 58), 25), session(at(10, 30), 20)] })).toBe('09:30');
  });

  it('stays clear of a phase on the timer now', () => {
    expect(offered({ live: { startedAt: at(10, 52) } })).toBe('10:25');
  });

  it('follows the last session on an earlier day, or is 9:00 on an empty one', () => {
    expect(offered({ day: earlier })).toBe('09:00');
    expect(offered({ day: earlier, sessions: [session(earlier, 25), session(earlier + 6 * 60 * MIN, 27)] })).toBe('15:30');
    // Too late in the evening to follow it: before it instead.
    expect(offered({ day: earlier, sessions: [session(earlier + (14 * 60 + 30) * MIN, 25)] })).toBe('23:05');
  });

  it('can be saved as offered', () => {
    const sessions = Array.from({ length: 8 }, (_, i) => session(at(6, 3) + i * 37 * MIN, 31));
    for (const minutes of [5, 25, 50, 90]) {
      const start = offered({ minutes, sessions });
      expect(addedSession({ ...base, start, minutes, sessions }).ok).toBe(true);
    }
  });

  it('gives a time even when the day is full', () => {
    expect(offered({ sessions: [session(at(0), 11 * 60 + 5)] })).toBe('10:40');
  });
});

it('writes a time field value in 24-hour form', () => {
  expect(timeValue(at(0, 5))).toBe('00:05');
  expect(timeValue(at(17, 40))).toBe('17:40');
});
