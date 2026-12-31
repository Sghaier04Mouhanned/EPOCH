// A button that acts only after being held, so one stray tap can't lose a
// session. It fills while held and drains when let go. Space and Enter hold
// it too. Assistive technology that only "clicks" can't hold, so a click that
// comes from neither the pointer nor the keyboard acts at once.

import { useEffect, useRef, useState } from 'react';

/** Matches the fill in CSS (.btn-hold.is-held::before). */
const HOLD_MS = 700;

export function HoldButton({ label, onHold }: { label: string; onHold: (by: 'pointer' | 'key' | 'click') => void }) {
  const [held, setHeld] = useState(false);
  const timer = useRef<number>(undefined);

  const release = () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setHeld(false);
  };
  const press = (by: 'pointer' | 'key') => {
    if (timer.current !== undefined) return;
    setHeld(true);
    timer.current = window.setTimeout(() => {
      release();
      onHold(by);
    }, HOLD_MS);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const isHoldKey = (key: string) => key === ' ' || key === 'Enter';
  return (
    <button
      type="button"
      className={`btn btn-text btn-hold${held ? ' is-held' : ''}`}
      onPointerDown={(e) => e.button === 0 && press('pointer')}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onBlur={release}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (!isHoldKey(e.key)) return;
        e.preventDefault();
        if (!e.repeat) press('key');
      }}
      onKeyUp={(e) => {
        if (!isHoldKey(e.key)) return;
        e.preventDefault(); // Space would click on the way up
        release();
      }}
      onClick={(e) => e.detail === 0 && onHold('click')}
    >
      <span className="btn-label">{label}</span>
    </button>
  );
}
