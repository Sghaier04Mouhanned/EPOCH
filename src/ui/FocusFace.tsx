// What can surround the time in the full-screen view (Settings > Appearance).
// The timer ticks several times a second, so each piece is redrawn only when
// what it shows has changed.

import { memo } from 'react';

const MARKS = 100;

/** A ring of a hundred marks around the time. They go out one by one, and the current one is lit. */
export function FocusDial({ progress }: { progress: number }) {
  return <DialMarks at={Math.min(MARKS - 1, Math.floor(progress * MARKS))} />;
}

const DialMarks = memo(function DialMarks({ at }: { at: number }) {
  return (
    <svg className="focus-dial" viewBox="0 0 600 600" aria-hidden="true">
      {Array.from({ length: MARKS }, (_, i) => {
        const state = i < at ? 'is-gone' : i === at ? 'is-current' : undefined;
        const inward = i < at ? 10 : i === at ? -8 : 0;
        return (
          <line
            key={i}
            className={state}
            x1="300"
            y1="22"
            x2="300"
            y2="50"
            style={{ transform: `rotate(${(i / MARKS) * 360}deg) translateY(${inward}px)` }}
          />
        );
      })}
    </svg>
  );
});
