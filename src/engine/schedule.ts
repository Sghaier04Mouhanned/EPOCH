// Projects the next few phases with clock times, for the "Up next" list.
// Assumes each phase runs to completion from now on; pure like the rest of
// the engine.

import { remainingMs } from './countdown';
import { phaseAfter, phaseDurationMs, type Phase, type PomodoroState, type Settings } from './pomodoro';

export interface PlannedPhase {
  phase: Phase;
  durationMs: number;
  startsAt: number;
  endsAt: number;
  /** Position in the focus cycle (1-based) for focus phases. */
  focusNumber?: number;
}

export function upcoming(state: PomodoroState, settings: Settings, now: number, count: number): PlannedPhase[] {
  const c = state.countdown;
  const firstEnd = c.status === 'running' ? c.endsAt : now + remainingMs(c, now);
  const plan: PlannedPhase[] = [
    {
      phase: state.phase,
      durationMs: c.durationMs,
      startsAt: c.status === 'idle' ? now : c.startedAt,
      endsAt: firstEnd,
      focusNumber: state.phase === 'focus' ? state.completedInCycle + 1 : undefined,
    },
  ];

  let phase = state.phase;
  let done = state.completedInCycle;
  let at = firstEnd;
  while (plan.length < count) {
    if (phase === 'focus') done += 1;
    ({ phase, completedInCycle: done } = phaseAfter(phase, done, settings));
    const durationMs = phaseDurationMs(phase, settings);
    plan.push({
      phase,
      durationMs,
      startsAt: at,
      endsAt: at + durationMs,
      focusNumber: phase === 'focus' ? done + 1 : undefined,
    });
    at += durationMs;
  }
  return plan;
}

/**
 * How long `epochs` focus sessions take back to back, with the breaks between
 * them (not after the last), starting from a cycle with `completedInCycle`
 * focus sessions already done.
 */
export function epochsSpanMs(epochs: number, completedInCycle: number, settings: Settings): number {
  let total = 0;
  let done = completedInCycle;
  for (let i = 0; i < epochs; i++) {
    total += phaseDurationMs('focus', settings);
    done += 1;
    if (i < epochs - 1) {
      const next = phaseAfter('focus', done, settings);
      total += phaseDurationMs(next.phase, settings);
      if (next.phase === 'longBreak') done = 0;
    }
  }
  return total;
}

/**
 * How many times Start is pressed over one whole cycle: for its first focus
 * session, then for every phase that doesn't begin by itself.
 */
export function startsPerCycle(settings: Settings): number {
  const sessions = Math.max(1, settings.longBreakEvery);
  return 1 + (settings.autoStartBreaks ? 0 : sessions) + (settings.autoStartFocus ? 0 : sessions - 1);
}

export interface CyclePhase {
  phase: Phase;
  durationMs: number;
  /** A skipped focus stays 'skipped': passed, but not done. */
  status: 'done' | 'skipped' | 'current' | 'ahead';
}

/** The whole cycle around the current phase: every focus session with the break after it, the long one last. */
export function cyclePhases(state: PomodoroState, settings: Settings): CyclePhase[] {
  const sessions = Math.max(1, settings.longBreakEvery);
  const done = state.completedInCycle;
  const last = sessions * 2 - 1;
  // Focus sits on the even places, breaks on the odd ones. A break follows the last finished
  // session, or the first place when that one was skipped.
  const current =
    state.phase === 'focus'
      ? Math.min(done * 2, last - 1)
      : state.phase === 'longBreak'
        ? last
        : Math.min(Math.max(1, done * 2 - 1), last);
  return Array.from({ length: last + 1 }, (_, i) => {
    const phase: Phase = i % 2 === 0 ? 'focus' : i === last ? 'longBreak' : 'shortBreak';
    if (i === current) return { phase: state.phase, durationMs: state.countdown.durationMs, status: 'current' };
    const status = i > current ? 'ahead' : phase === 'focus' && i / 2 >= done ? 'skipped' : 'done';
    return { phase, durationMs: phaseDurationMs(phase, settings), status };
  });
}
