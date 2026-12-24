import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { elapsedMs, remainingMs } from '../engine/countdown';
import type { BrowserApp } from '../app/browser';
import { useTimer } from '../app/useTimer';
import { FOCUS_EXIT_MS, FocusOverlay, isFocusRunning } from './FocusOverlay';
import { usePresence } from './usePresence';
import { PHASE_LABEL, formatCountdown } from './format';
import { SettingsScreen } from './SettingsScreen';
import { StatsScreen } from './StatsScreen';
import { TimerScreen } from './TimerScreen';
import { useWidth } from './useWidth';
import { WrappedRoute } from './WrappedRoute';

type Route = 'timer' | 'stats' | 'settings' | 'wrapped';

const ROUTES: { id: Route; label: string; href: string }[] = [
  { id: 'timer', label: 'Timer', href: '#/' },
  { id: 'stats', label: 'Stats', href: '#/stats' },
  { id: 'settings', label: 'Settings', href: '#/settings' },
];

function readRoute(): Route {
  const hash = location.hash.replace(/^#\/?/, '');
  return hash === 'stats' || hash === 'settings' || hash === 'wrapped' ? hash : 'timer';
}

function useRoute(): Route {
  return useSyncExternalStore((cb) => {
    let shown = readRoute();
    // A new screen crossfades in a view transition: the old one fades out as the new one fades up
    // (CSS under data-transition="screen"). Wrapped has its own entrance, so it switches plainly.
    const onHash = () => {
      const next = readRoute();
      const plain =
        next === shown ||
        next === 'wrapped' ||
        shown === 'wrapped' ||
        typeof document.startViewTransition !== 'function' ||
        matchMedia('(prefers-reduced-motion: reduce)').matches;
      shown = next;
      if (plain) return cb();
      const root = document.documentElement;
      root.dataset.transition = 'screen';
      document.startViewTransition(() => flushSync(cb)).finished.finally(() => delete root.dataset.transition);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, readRoute);
}

export function App({ app }: { app: BrowserApp }) {
  const snapshot = useTimer(app.store);
  const route = useRoute();
  const { state, now } = snapshot;

  // The tab title carries the countdown, so it can be read from another tab.
  useEffect(() => {
    document.title =
      state.countdown.status === 'idle'
        ? 'Epoch'
        : `${formatCountdown(remainingMs(state.countdown, now))} · ${PHASE_LABEL[state.phase]} · Epoch`;
  }, [state, now]);

  const focusRunning = isFocusRunning(state);
  const overlay = usePresence(focusRunning, FOCUS_EXIT_MS);
  // Wrapped opens over Stats, which stays the screen (and the tab) underneath.
  const screen = route === 'wrapped' ? 'stats' : route;

  // The underline under the current tab, which slides to a new one (placed again if the links' widths change).
  const [nav, navWidth] = useWidth<HTMLElement>();
  const [underline, setUnderline] = useState<{ left: number; width: number }>();
  useLayoutEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    setUnderline(link ? { left: link.offsetLeft, width: link.offsetWidth } : undefined);
  }, [screen, navWidth, nav]);

  return (
    <>
      {route === 'wrapped' && !focusRunning && <WrappedRoute app={app} now={now} />}
      {overlay.mounted && <FocusOverlay store={app.store} state={state} now={now} leaving={overlay.leaving} />}
      <header className={focusRunning || route === 'wrapped' ? 'topbar is-behind' : 'topbar'} inert={focusRunning || route === 'wrapped'}>
        <div className="topbar-inner">
          <a className="wordmark" href="#/">
            <Mark
              progress={state.countdown.status === 'idle' ? undefined : elapsedMs(state.countdown, now) / state.countdown.durationMs}
              isBreak={state.phase !== 'focus'}
            />
            Epoch
          </a>
          <nav ref={nav} aria-label="Main">
            {ROUTES.map((r) => (
              <a key={r.id} href={r.href} aria-current={screen === r.id ? 'page' : undefined}>
                {r.label}
              </a>
            ))}
            {underline && (
              <span
                className="nav-underline"
                style={{ transform: `translateX(${underline.left}px)`, width: underline.width }}
                aria-hidden="true"
              />
            )}
          </nav>
        </div>
      </header>
      <main className={focusRunning || route === 'wrapped' ? 'canvas is-behind' : 'canvas'} inert={focusRunning || route === 'wrapped'}>
        {/* A new screen rises into place. */}
        <div key={screen} className="screen">
          {screen === 'timer' && <TimerScreen app={app} snapshot={snapshot} />}
          {screen === 'stats' && <StatsScreen app={app} snapshot={snapshot} />}
          {screen === 'settings' && <SettingsScreen app={app} snapshot={snapshot} />}
        </div>
      </main>
    </>
  );
}

/**
 * A ring with a quarter elapsed: the product's mark. While a phase runs (or
 * is paused) the ring shows that phase's progress instead, lavender for
 * focus and grey for a break, so it can be read from any screen.
 */
function Mark({ progress, isBreak }: { progress: number | undefined; isBreak: boolean }) {
  const shown = progress ?? 0.25;
  return (
    <svg className="mark" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="7" fill="none" stroke="var(--raised-2)" strokeWidth="2.5" />
      <circle
        className={progress !== undefined && isBreak ? 'mark-arc is-break' : 'mark-arc'}
        cx="9"
        cy="9"
        r="7"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray="100"
        strokeDashoffset={100 - Math.min(1, shown) * 100}
        transform="rotate(-90 9 9)"
      />
    </svg>
  );
}
