// A countdown that never jiggles: each character sits centred in its own
// fixed-width slot. Tabular figures would do the same job, but Inter's
// tabular "1" carries a foot serif that reads as a typewriter at large sizes.
// A digit that just changed is a new element with the "rolls" class, so it
// drops into place (CSS); nothing animates on the first render. The colon is
// new every time the value changes, so while the timer runs it can soften once
// a second (the `is-running` class on a parent, in CSS). The slots are
// hidden from assistive technology; the element with role="timer" around them
// carries the time.

import { useEffect, useRef, useState } from 'react';

const COUNT_MS = 800;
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
