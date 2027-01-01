// Epoch Wrapped: the year as a story of full-screen cards. Private by design:
// computed in this browser from this browser's history, with no sharing.
// Tap the right or left half, swipe, or use the arrow keys; Escape closes.

import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { WrapData } from '../stats/wrap';
import type { YearShape } from '../stats/year';
import type { Subject } from '../study/subjects';
import { buildCards } from './WrappedCards';

/** How far a finger travels sideways before it is a swipe. */
const SWIPE_PX = 40;

/**
 * The full screen Wrapped is on: its colour, and the way out. The keyboard
 * starts on the screen itself, so Space turns the page rather than pressing Close.
 */
export function WrapScreen(props: { label: string; field: string | number; onClose: () => void; children: ReactNode; onSwipe?: (forward: boolean) => void }) {
  const screen = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | undefined>(undefined);

  useEffect(() => {
    screen.current?.focus({ preventScroll: true });
    document.body.classList.add('is-locked');
    return () => document.body.classList.remove('is-locked');
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      props.onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onPointerUp = (e: PointerEvent) => {
    const start = from.current;
    from.current = undefined;
    if (!start || !props.onSwipe) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - start.y)) props.onSwipe(dx < 0);
  };

  return (
    <div
      ref={screen}
      tabIndex={-1}
      className={`wrapped in-dark wrap-field-${props.field}`}
      role="dialog"
      aria-modal="true"
      aria-label={props.label}
      // A mouse clicks; only a finger or a pen swipes.
      onPointerDown={(e) => (from.current = e.pointerType === 'mouse' ? undefined : { x: e.clientX, y: e.clientY })}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (from.current = undefined)}
    >
      <button type="button" className="wrap-close" onClick={props.onClose}>
        Close
      </button>
      {props.children}
    </div>
  );
}

export function Wrapped(props: { wrap: WrapData; year: YearShape; subjects: Subject[]; now: number; onClose: () => void }) {
  const { wrap, year, subjects, now, onClose } = props;
  // The clock ticks while the story is open; only a new day could change what it says.
  const today = new Date(now).toDateString();
  const cards = useMemo(() => buildCards(wrap, year, new Map(subjects.map((s) => [s.id, s])), now), [wrap, year, subjects, today]);
  const [at, setAt] = useState(0);
  const index = Math.min(at, cards.length - 1);
  const card = cards[index]!;
  const last = index === cards.length - 1;

  const next = () => (last ? onClose() : setAt(index + 1));
  const prev = () => setAt(Math.max(0, index - 1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = (e.target as HTMLElement).closest('button');
      const go = { ArrowRight: next, ArrowLeft: prev, Home: () => setAt(0), End: () => setAt(cards.length - 1) }[e.key] ?? (e.key === ' ' && !onButton ? next : undefined);
      if (!go) return;
      e.preventDefault();
      go();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <WrapScreen label={`Epoch Wrapped ${wrap.year}`} field={card.field} onClose={onClose} onSwipe={(forward) => (forward ? (last ? undefined : next()) : prev())}>
      {/* For a pointer only: the keyboard has Home, End and the arrows. */}
      <div className="wrap-progress" aria-hidden="true">
        {cards.map((c, i) => (
          <button key={c.key} type="button" tabIndex={-1} className={i <= index ? 'is-seen' : undefined} onClick={() => setAt(i)} />
        ))}
      </div>

      <button type="button" className="wrap-zone wrap-zone-prev" onClick={prev} disabled={index === 0} aria-label="Previous card" />
      <button type="button" className="wrap-zone wrap-zone-next" onClick={next} aria-label={last ? 'Close Wrapped' : 'Next card'} />

      <div className="wrap-stage" aria-live="polite">
        <section key={card.key} className={`wrap-card is-${card.layout} wrap-${card.key}`} aria-label={`Card ${index + 1} of ${cards.length}`}>
          {card.body}
        </section>
      </div>

      {index === 0 && (
        <p className="wrap-hint" aria-hidden="true">
          <span className="for-touch">Tap or swipe to begin</span>
          <span className="for-keys">Click, or press → to begin</span>
        </p>
      )}
    </WrapScreen>
  );
}
