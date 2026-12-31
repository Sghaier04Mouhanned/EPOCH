import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, initialState, reduce } from '../src/engine/pomodoro';
import { closing } from '../src/ui/Digits';

const T0 = 1_700_000_000_000;
const S = DEFAULT_SETTINGS;
const end = T0 + 25 * 60_000;

describe("a session's last ten seconds", () => {
  const running = reduce(initialState(S), { type: 'start', now: T0 }, S).state;

  it('steps from 0 to 1 over them, and holds while paused', () => {
    expect([60_000, 10_000, 9_000, 5_000, 1_000, 0].map((left) => closing(running, end - left))).toEqual([0, 0, 0.1, 0.5, 0.9, 1]);
    const paused = reduce(running, { type: 'pause', now: end - 5_000 }, S).state;
    expect(closing(paused, end + 60_000)).toBe(0.5);
  });

  it('is only for a focus session under way', () => {
    expect(closing(initialState(S), T0)).toBe(0);
    const onBreak = reduce(running, { type: 'tick', now: end }, S).state;
    const started = reduce(onBreak, { type: 'start', now: end }, S).state;
    expect(closing(started, end + 5 * 60_000 - 2_000)).toBe(0);
  });
});
