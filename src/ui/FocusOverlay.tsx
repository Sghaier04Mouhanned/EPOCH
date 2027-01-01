// While a focus session runs, the countdown fills the whole window with one
// control: Pause. Pausing (or the session ending) returns the normal screen.
// The digits grow out of the Timer screen's countdown on the way in and
// shrink back into it on the way out; elsewhere they just settle into place.
// Around the time, the view chosen in Settings shows how much is left.

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { elapsedMs, remainingMs } from '../engine/countdown';
import type { PomodoroState } from '../engine/pomodoro';
import type { TimerStore } from '../app/timerStore';
import { closingStyle, Digits } from './Digits';
import { FocusDial, FocusRuler } from './FocusFace';
import { formatCountdown } from './format';
import { focusViewStore } from './prefs';

export const isFocusRunning = (state: PomodoroState) =>
  state.phase === 'focus' && state.countdown.status === 'running';

/** Matches the overlay's exit (usePresence in App). */
export const FOCUS_EXIT_MS = 300;
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The transform that puts `el` over the Timer screen's countdown digits, if they are on the page. */
function overCountdown(el: HTMLElement): string | undefined {
  const target = document.querySelector('.countdown .digits .digits-slots')?.getBoundingClientRect();
  if (!target?.height) return undefined;
  // Measure where the digits really sit, not where a flight already under way has put them.
  for (const a of el.getAnimations()) a.cancel();
  const own = el.getBoundingClientRect();
  const dx = target.left + target.width / 2 - (own.left + own.width / 2);
  const dy = target.top + target.height / 2 - (own.top + own.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${target.height / own.height})`;
}

export function FocusOverlay(props: { store: TimerStore; state: PomodoroState; now: number; leaving: boolean }) {
  const { store, state, now, leaving } = props;
  const pause = useRef<HTMLButtonElement>(null);
  const digits = useRef<HTMLParagraphElement>(null);
  const time = formatCountdown(remainingMs(state.countdown, now));
  const view = useSyncExternalStore(focusViewStore.subscribe, focusViewStore.get);
  // On the way out the timer may already be on the break: hold the session's own progress until it's gone.
  const held = useRef({ progress: 0, durationMs: state.countdown.durationMs });
  const { progress, durationMs } = leaving
    ? held.current
    : { progress: elapsedMs(state.countdown, now) / state.countdown.durationMs, durationMs: state.countdown.durationMs };
  useEffect(() => {
    held.current = { progress, durationMs };
  }, [progress, durationMs]);

  // In: grow from the countdown's place on the page (hidden behind the overlay, but still laid out).
  useLayoutEffect(() => {
    const slots = digits.current?.querySelector<HTMLElement>('.digits-slots');
    const from = slots && !reducedMotion() ? overCountdown(slots) : undefined;
    if (!slots || !from) return;
    digits.current!.style.animation = 'none'; // instead of the plain settle
    slots.animate([{ transform: from }, { transform: 'none' }], { duration: 460, easing: EASE });
  }, []);

  // Out: shrink back into the countdown while the overlay fades.
  useLayoutEffect(() => {
    const slots = digits.current?.querySelector<HTMLElement>('.digits-slots');
    const to = leaving && slots && !reducedMotion() ? overCountdown(slots) : undefined;
    if (!slots || !to) return;
    slots.animate([{ transform: 'none' }, { transform: to }], { duration: FOCUS_EXIT_MS, easing: EASE, fill: 'forwards' });
  }, [leaving]);

  // Take focus and stop the page behind from scrolling; give both back on the way out.
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    opener.current ??= document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // No focus ring for this programmatic move (a mouse click on Start should not leave one).
    pause.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    document.body.classList.add('is-locked');
    return () => {
      document.body.classList.remove('is-locked');
      opener.current?.focus({ preventScroll: true });
    };
  }, []);

  // Space pauses. On the focused button the browser already turns Space into a click.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      store.pause();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  return (
    <div
      className={`focus-overlay${leaving ? ' is-leaving' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Focus session"
      data-view={view}
    >
      {/* The whole window as a progress bar: full at the start, down to the floor at the end. */}
      {view === 'level' && <span className="focus-level" style={{ transform: `translateY(${progress * 100}%)` }} aria-hidden="true" />}
      <div className="focus-face">
        {view === 'dial' && <FocusDial progress={progress} />}
        <p ref={digits} className={`focus-digits is-running${time.length > 5 ? ' has-hours' : ''}`} role="timer" aria-live="off" aria-label={time} style={closingStyle(state, now)}>
          <Digits value={time} />
        </p>
      </div>
      {view === 'ruler' && <FocusRuler leftMs={(1 - progress) * durationMs} durationMs={durationMs} />}
      <button ref={pause} type="button" className="btn btn-primary focus-pause" onClick={store.pause} aria-keyshortcuts="Space">
        Pause
      </button>
    </div>
  );
}
