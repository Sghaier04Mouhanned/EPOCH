// A countdown that never jiggles: each character sits centred in its own
// fixed-width slot. Tabular figures would do the same job, but Inter's
// tabular "1" carries a foot serif that reads as a typewriter at large sizes.
// A digit that just changed is a new element with the "rolls" class, so it
// drops into place (CSS); nothing animates on the first render. The colon is
// new every time the value changes, so while the timer runs it can soften once
// a second (the `is-running` class on a parent, in CSS). The slots are
// hidden from assistive technology; the element with role="timer" around them
// carries the time.

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { remainingMs } from '../engine/countdown';
import type { PomodoroState } from '../engine/pomodoro';

const COUNT_MS = 800;
const CLOSING_SECONDS = 10;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Digits({ value, className }: { value: string; className?: string }) {
  const previous = useRef(value);
  const before = previous.current;
  useEffect(() => {
    previous.current = value;
  });

  return (
    <span className={`digits-slots ${className ?? ''}`} aria-hidden="true">
      {[...value].map((ch, i) => {
        const changed = before.length === value.length && before[i] !== ch;
        return (
          <span key={i} className={ch === ':' ? 'slot slot-colon' : 'slot'}>
            <span key={ch === ':' ? value : ch} className={changed ? 'slot-char rolls' : 'slot-char'}>
              {ch}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** How far into the last ten seconds of a focus session the timer is: 0 before them, 1 at the end. */
export function closing(state: PomodoroState, now: number): number {
  if (state.phase !== 'focus' || state.countdown.status === 'idle') return 0;
  const seconds = Math.ceil(remainingMs(state.countdown, now) / 1000);
  return Math.max(0, CLOSING_SECONDS - seconds) / CLOSING_SECONDS;
}

/** The digits grow bolder as a session closes, a step each second, and relax after it (CSS). */
export const closingStyle = (state: PomodoroState, now: number) => ({ '--closing': closing(state, now) }) as CSSProperties;

const WIND_MS = 500;

/**
 * Winds a remaining time back up when it is reset: call `wind(from)` as the
 * reset happens, and the returned time eases from there to `ms` before
 * following it again.
 */
export function useWindUp(ms: number): { shown: number; winding: boolean; wind: (from: number) => void } {
  const [from, setFrom] = useState<number>();
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (from === undefined) return;
    let start: number | undefined;
    let frame = requestAnimationFrame(function step(t) {
      start ??= t;
      const p = Math.min(1, (t - start) / WIND_MS);
      setProgress(p);
      if (p < 1) frame = requestAnimationFrame(step);
      else setFrom(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [from]);
  return {
    shown: from === undefined ? ms : from + (ms - from) * (1 - (1 - progress) ** 3),
    winding: from !== undefined,
    wind: (at) => {
      if (reducedMotion()) return;
      setProgress(0);
      setFrom(at);
    },
  };
}

/**
 * A figure that counts up from zero when it first appears (easing out over
 * 800 ms), then simply follows its value, live updates included.
 */
export function CountUp({ value, format = String }: { value: number; format?: (n: number) => string }) {
  const [progress, setProgress] = useState(() => (reducedMotion() ? 1 : 0));
  useEffect(() => {
    if (reducedMotion()) return;
    // Timed from the first frame: a frame's timestamp can be earlier than performance.now() here.
    let start: number | undefined;
    let frame = 0;
    const step = (t: number) => {
      start ??= t;
      const p = Math.min(1, (t - start) / COUNT_MS);
      setProgress(p);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <>{format(Math.round(value * (1 - (1 - progress) ** 3)))}</>;
}

/** A count that drops into place when it changes, like the countdown's digits. Not on the first render. */
export function Rolling({ value }: { value: number }) {
  const previous = useRef(value);
  const changed = previous.current !== value;
  useEffect(() => {
    previous.current = value;
  });
  return (
    <span key={value} className={changed ? 'rolling rolls' : 'rolling'}>
      {value}
    </span>
  );
}
