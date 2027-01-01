import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, initialState, reduce, type PomodoroState } from '../src/engine/pomodoro';
import { cyclePhases, epochsSpanMs, startsPerCycle, upcoming } from '../src/engine/schedule';

const T0 = 1_700_000_000_000;
const MIN = 60_000;
const S = DEFAULT_SETTINGS;

describe('startsPerCycle', () => {
  it('counts the first focus and every phase the timer waits at', () => {
    const starts = (autoStartBreaks: boolean, autoStartFocus: boolean, longBreakEvery = 4) =>
      startsPerCycle({ ...S, autoStartBreaks, autoStartFocus, longBreakEvery });
    expect([starts(false, false), starts(true, false), starts(false, true), starts(true, true)]).toEqual([8, 4, 5, 1]);
    expect([starts(false, false, 1), starts(true, false, 1)]).toEqual([2, 1]);
  });
});

describe('upcoming', () => {
  it('projects from now when idle, alternating focus and short breaks', () => {
    const plan = upcoming(initialState(S), S, T0, 4);
    expect(plan.map((p) => [p.phase, p.focusNumber])).toEqual([
      ['focus', 1],
      ['shortBreak', undefined],
      ['focus', 2],
      ['shortBreak', undefined],
    ]);
    expect(plan[0]).toMatchObject({ startsAt: T0, endsAt: T0 + 25 * MIN });
    expect(plan[3]).toMatchObject({ startsAt: T0 + 55 * MIN, endsAt: T0 + 60 * MIN });
  });

  it('keeps the real start and end of a running phase', () => {
    const running = reduce(initialState(S), { type: 'start', now: T0 }, S).state;
    const [current, next] = upcoming(running, S, T0 + 10 * MIN, 2);
    expect(current).toMatchObject({ startsAt: T0, endsAt: T0 + 25 * MIN });
    expect(next).toMatchObject({ phase: 'shortBreak', startsAt: T0 + 25 * MIN });
  });

  it('moves the projected end while paused', () => {
    let state = reduce(initialState(S), { type: 'start', now: T0 }, S).state;
    state = reduce(state, { type: 'pause', now: T0 + 10 * MIN }, S).state;
    const [current] = upcoming(state, S, T0 + 30 * MIN, 1);
    expect(current?.endsAt).toBe(T0 + 45 * MIN); // 15 minutes left, counted from now
  });

  it('puts the long break after the last focus of the cycle and restarts the count', () => {
    const third: PomodoroState = { phase: 'focus', countdown: { status: 'idle', durationMs: 25 * MIN }, completedInCycle: 3 };
    const plan = upcoming(third, S, T0, 4);
    expect(plan.map((p) => [p.phase, p.focusNumber])).toEqual([
      ['focus', 4],
      ['longBreak', undefined],
      ['focus', 1],
      ['shortBreak', undefined],
    ]);
  });
});

describe('epochsSpanMs', () => {
  it('adds the breaks between epochs, with a long break when the cycle fills', () => {
    expect(epochsSpanMs(1, 0, S)).toBe(25 * MIN);
    expect(epochsSpanMs(2, 0, S)).toBe(55 * MIN);
    // 4 epochs from a fresh cycle: 4 x 25 + 3 short breaks.
    expect(epochsSpanMs(4, 0, S)).toBe(115 * MIN);
    // 2 epochs with 3 already done: the 4th is followed by a long break.
    expect(epochsSpanMs(2, 3, S)).toBe((25 + 15 + 25) * MIN);
    expect(epochsSpanMs(0, 0, S)).toBe(0);
  });
});

describe('the whole cycle', () => {
  const finish = (state: PomodoroState) => {
    const running = reduce(state, { type: 'start', now: T0 }, S).state;
    return reduce(running, { type: 'tick', now: T0 + running.countdown.durationMs }, S).state;
  };
  const statuses = (state: PomodoroState) => cyclePhases(state, S).map((p) => p.status);

  it('lays out four sessions with their breaks, the long one last', () => {
    expect(cyclePhases(initialState(S), S).map((p) => [p.phase, p.durationMs / MIN])).toEqual([
      ['focus', 25], ['shortBreak', 5], ['focus', 25], ['shortBreak', 5], ['focus', 25], ['shortBreak', 5], ['focus', 25], ['longBreak', 15],
    ]);
  });

  it('moves one place along as each phase finishes, and starts over after the long break', () => {
    let state = initialState(S);
    for (let place = 0; place < 8; place++) {
      expect(statuses(state)).toEqual(Array.from({ length: 8 }, (_, i) => (i < place ? 'done' : i === place ? 'current' : 'ahead')));
      state = finish(state);
    }
    expect(statuses(state)[0]).toBe('current');
  });

  it('does not count a skipped session as done', () => {
    const skipped = reduce(initialState(S), { type: 'skip', now: T0 }, S).state;
    expect(statuses(skipped).slice(0, 3)).toEqual(['skipped', 'current', 'ahead']);
  });

  it('holds together when the cycle is made shorter part way through', () => {
    const state: PomodoroState = { ...initialState(S), completedInCycle: 5 };
    for (const longBreakEvery of [1, 2, 4]) {
      expect(cyclePhases(state, { ...S, longBreakEvery }).filter((p) => p.status === 'current')).toHaveLength(1);
    }
  });
});
