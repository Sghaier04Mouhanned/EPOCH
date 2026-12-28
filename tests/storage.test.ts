import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, initialState, reduce, type SessionRecord } from '../src/engine/pomodoro';
import { ACTIVE_TIMER_KEY, loadActiveTimer, saveActiveTimer } from '../src/storage/activeTimer';
import { buildBackup, importSessions, parseBackup } from '../src/storage/backup';
import { memoryRepo } from './helpers';
import { memoryStorage } from '../src/storage/kv';
import { sessionId, toStored } from '../src/storage/sessions';
import type { DayPlan } from '../src/study/plans';
import type { Subject } from '../src/study/subjects';
import { SETTINGS_KEY, loadSettings, sanitizeSettings, saveSettings } from '../src/storage/settings';

const T0 = 1_700_000_000_000;
const MIN = 60_000;

describe('settings', () => {
  it('uses defaults when nothing is saved or the value is unreadable', () => {
    const s = memoryStorage();
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
    s.setItem(SETTINGS_KEY, '{not json');
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trips', () => {
    const s = memoryStorage();
    const custom = { ...DEFAULT_SETTINGS, focusMinutes: 50, autoStartBreaks: true };
    saveSettings(s, custom);
    expect(loadSettings(s)).toEqual(custom);
  });

  it('replaces only the invalid fields with defaults', () => {
    expect(
      sanitizeSettings({ focusMinutes: 40, shortBreakMinutes: 0, longBreakMinutes: 'x', longBreakEvery: 2.5, autoStartFocus: 1 }),
    ).toEqual({ ...DEFAULT_SETTINGS, focusMinutes: 40 });
  });
});

describe('active timer', () => {
  it('round-trips a running timer', () => {
    const s = memoryStorage();
    const running = reduce(initialState(DEFAULT_SETTINGS), { type: 'start', now: T0 }, DEFAULT_SETTINGS).state;
    saveActiveTimer(s, running);
    expect(loadActiveTimer(s)).toEqual(running);
  });

  it.each([
    ['corrupt JSON', '{"phase":'],
    ['unknown phase', JSON.stringify({ phase: 'nap', completedInCycle: 0, countdown: { status: 'idle', durationMs: 1 } })],
    ['missing endsAt', JSON.stringify({ phase: 'focus', completedInCycle: 0, countdown: { status: 'running', durationMs: 1, startedAt: 0 } })],
    ['negative cycle', JSON.stringify({ phase: 'focus', completedInCycle: -1, countdown: { status: 'idle', durationMs: 1 } })],
  ])('ignores a saved value with %s', (_, raw) => {
    const s = memoryStorage();
    s.setItem(ACTIVE_TIMER_KEY, raw);
    expect(loadActiveTimer(s)).toBeUndefined();
  });
});

describe('backup', () => {
  const record: SessionRecord = {
    phase: 'focus',
    startedAt: T0,
    endedAt: T0 + 25 * MIN,
    plannedMs: 25 * MIN,
    actualMs: 25 * MIN,
    completed: true,
  };

  const math: Subject = { id: 'm', name: 'Math', colour: 0, archived: false, createdAt: T0 };
  const plan: DayPlan = { day: '2023-11-14', items: [{ id: 'p1', subjectId: 'm', topic: 'Integrals', epochs: 4 }] };
  const tagged: SessionRecord = { ...record, subjectId: 'm', topic: 'Integrals' };

  it('round-trips settings, sessions, subjects and plans', () => {
    const backup = buildBackup(DEFAULT_SETTINGS, [toStored(tagged)], [math], [plan], T0);
    expect(backup).toMatchObject({ version: 2, exportedAt: new Date(T0).toISOString() });
    expect(parseBackup(JSON.stringify(backup))).toEqual({
      ok: true,
      settings: DEFAULT_SETTINGS,
      sessions: [toStored(tagged)],
      subjects: [math],
      plans: [plan],
      skipped: 0,
    });
  });

  it('still reads version 1 files, with no subjects or plans', () => {
    const v1 = { app: 'epoch', version: 1, settings: {}, sessions: [record] };
    expect(parseBackup(JSON.stringify(v1))).toMatchObject({ ok: true, sessions: [toStored(record)], subjects: [], plans: [] });
  });

  it('drops a subject the file does not contain from its sessions and plans', () => {
    const file = buildBackup(DEFAULT_SETTINGS, [toStored(tagged)], [], [plan], T0);
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed).toMatchObject({ ok: true, sessions: [toStored(record)], plans: [] });
  });

  it('skips unreadable subjects and plans and counts them', () => {
    const file = { ...buildBackup(DEFAULT_SETTINGS, [], [math], [plan], T0) } as Record<string, unknown>;
    file.subjects = [math, { id: 'x', name: '', colour: 99 }];
    file.plans = [plan, { day: 'tomorrow', items: [] }];
    expect(parseBackup(JSON.stringify(file))).toMatchObject({ ok: true, subjects: [math], plans: [plan], skipped: 2 });
  });

  it('skips invalid sessions, drops unknown fields and recomputes ids', () => {
    const file = {
      app: 'epoch',
      version: 1,
      settings: {},
      sessions: [{ ...record, id: 'tampered', extra: true }, { ...record, endedAt: T0 - 1 }, 'junk'],
    };
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed).toMatchObject({ ok: true, skipped: 2 });
    if (parsed.ok) expect(parsed.sessions).toEqual([{ id: sessionId(record), ...record }]);
  });

  it('keeps the mark on a session added by hand, and only on focus sessions', () => {
    const added: SessionRecord = { ...record, added: true };
    const breakMarked = { ...record, phase: 'shortBreak', startedAt: T0 + 30 * MIN, endedAt: T0 + 35 * MIN, added: true };
    const file = { app: 'epoch', version: 2, settings: {}, sessions: [added, breakMarked, { ...record, startedAt: T0 + 60 * MIN, endedAt: T0 + 85 * MIN, added: 'yes' }] };
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed).toMatchObject({ ok: true, skipped: 1 });
    if (parsed.ok) {
      expect(parsed.sessions[0]).toEqual(toStored(added));
      expect(parsed.sessions[1]).not.toHaveProperty('added');
    }
  });

  it.each([
    ['not JSON', 'nope', 'not valid JSON'],
    ['another app', JSON.stringify({ app: 'other', version: 1, sessions: [] }), 'not an Epoch backup'],
    ['a future version', JSON.stringify({ app: 'epoch', version: 9, sessions: [] }), 'Unsupported backup version'],
    ['no sessions', JSON.stringify({ app: 'epoch', version: 1 }), 'no session list'],
  ])('rejects %s', (_, text, message) => {
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain(message);
  });
});

describe('importSessions', () => {
  const rec = (startedAt: number): SessionRecord => ({
    phase: 'focus',
    startedAt,
    endedAt: startedAt + 25 * MIN,
    plannedMs: 25 * MIN,
    actualMs: 25 * MIN,
    completed: true,
  });

  it('adds new sessions, counts the ones already there and never doubles them', async () => {
    const repo = memoryRepo();
    await repo.put(toStored(rec(T0)));
    const result = await importSessions(repo, [toStored(rec(T0)), toStored(rec(T0 + 30 * MIN))]);
    expect(result).toEqual({ added: 1, alreadyHere: 1 });
    expect(repo.rows.size).toBe(2);
  });
});
