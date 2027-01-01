// Where the app is, read from the address (#/stats), and what moving between
// screens does. A new screen opens at its top with the keyboard on its
// heading, so a screen reader names it and Space reaches the timer. Back
// returns to where the screen was scrolled. Wrapped opens over Stats, which
// keeps its place underneath.

import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

export type Screen = 'timer' | 'stats' | 'settings';

export interface Route {
  screen: Screen;
  /** Wrapped is open, over Stats. */
  wrapped: boolean;
}

/** An address the app doesn't know opens the Timer. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#\/?/, '').replace(/\/$/, '');
  if (path === 'wrapped') return { screen: 'stats', wrapped: true };
  return { screen: path === 'stats' || path === 'settings' ? path : 'timer', wrapped: false };
}

/** What each step in the browser's history remembers about itself (history.state). */
interface Step {
  id: string;
  /** Wrapped opened from Stats: closing it is a step back. */
  overStats?: boolean;
}

/** How far down each step was scrolled when it was left. */
const scrolled = new Map<string, number>();
const thisStep = () => (history.state as { epoch?: Step } | null)?.epoch;

function markStep(step: Step): Step {
  history.replaceState({ epoch: step }, '');
  return step;
}
const newStep = (overStats = false) =>
  markStep({ id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, ...(overStats ? { overStats } : {}) });

/** Scroll to `top`, trying again for half a second while the screen is still too short for it. */
function scrollTo(top: number, tries = 30) {
  window.scrollTo(0, top);
  if (tries > 0 && top - window.scrollY > 1) requestAnimationFrame(() => scrollTo(top, tries - 1));
}

function focusHeading() {
  const heading = document.querySelector<HTMLElement>('main h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function subscribe(changed: () => void): () => void {
  let shown = parseRoute(location.hash);
  let step = thisStep() ?? newStep();
  /** What had the keyboard when Wrapped opened; it gets it back. */
  let opener: HTMLElement | undefined;
  // The app puts screens back where they were; a reload is still the browser's job.
  const own = () => (history.scrollRestoration = 'manual');
  const release = () => (history.scrollRestoration = 'auto');
  own();

  const onHash = () => {
    const next = parseRoute(location.hash);
    const from = shown;
    shown = next;
    scrolled.set(step.id, window.scrollY);
    // A step seen before is Back or Forward; anything else is a link.
    step = thisStep() ?? newStep(next.wrapped && from.screen === 'stats' && !from.wrapped);
    // Opening or closing Wrapped leaves Stats as it was.
    if (next.screen === from.screen) {
      if (next.wrapped && document.activeElement instanceof HTMLElement) opener = document.activeElement;
      flushSync(changed);
      if (from.wrapped) (opener?.isConnected ? opener : undefined)?.focus({ preventScroll: true });
      return;
    }

    const show = () => {
      flushSync(changed);
      scrollTo(scrolled.get(step.id) ?? 0);
      focusHeading();
    };
    // The old screen fades out as the new one fades up, in a view transition (CSS under
    // data-transition="screen"). Wrapped has its own entrance, so around it screens switch plainly.
    if (
      next.wrapped ||
      from.wrapped ||
      typeof document.startViewTransition !== 'function' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return show();
    }
    const root = document.documentElement;
    root.dataset.transition = 'screen';
    document.startViewTransition(show).finished.finally(() => delete root.dataset.transition);
  };

  window.addEventListener('hashchange', onHash);
  window.addEventListener('pagehide', release);
  window.addEventListener('pageshow', own);
  return () => {
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('pagehide', release);
    window.removeEventListener('pageshow', own);
  };
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => location.hash));
}

/** Back to Stats: a step back when Wrapped was opened from there, so the browser's Back never reopens it. */
export function closeWrapped() {
  if (thisStep()?.overStats) history.back();
  else location.replace('#/stats');
}
