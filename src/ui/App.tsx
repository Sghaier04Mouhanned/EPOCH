import { useEffect, useSyncExternalStore } from 'react';
import { remainingMs } from '../engine/countdown';
import type { BrowserApp } from '../app/browser';
import { useTimer } from '../app/useTimer';
import { FOCUS_EXIT_MS, FocusOverlay, isFocusRunning } from './FocusOverlay';
import { usePresence } from './usePresence';
import { PHASE_LABEL, formatCountdown } from './format';
import { SettingsScreen } from './SettingsScreen';
import { StatsScreen } from './StatsScreen';
import { TimerScreen } from './TimerScreen';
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
    window.addEventListener('hashchange', cb);
    return () => window.removeEventListener('hashchange', cb);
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

  return (
    <>
      {route === 'wrapped' && !focusRunning && <WrappedRoute app={app} now={now} />}
      {overlay.mounted && <FocusOverlay store={app.store} state={state} now={now} leaving={overlay.leaving} />}
      <header className={focusRunning || route === 'wrapped' ? 'topbar is-behind' : 'topbar'} inert={focusRunning || route === 'wrapped'}>
        <div className="topbar-inner">
          <a className="wordmark" href="#/">
            <Mark />
            Epoch
          </a>
          <nav aria-label="Main">
            {ROUTES.map((r) => (
              <a key={r.id} href={r.href} aria-current={route === r.id || (route === 'wrapped' && r.id === 'stats') ? 'page' : undefined}>
                {r.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className={focusRunning || route === 'wrapped' ? 'canvas is-behind' : 'canvas'} inert={focusRunning || route === 'wrapped'}>
        {route === 'timer' && <TimerScreen app={app} snapshot={snapshot} />}
        {(route === 'stats' || route === 'wrapped') && <StatsScreen app={app} snapshot={snapshot} />}
        {route === 'settings' && <SettingsScreen app={app} snapshot={snapshot} />}
      </main>
    </>
  );
}

/** A ring with a quarter elapsed: the product's mark. */
function Mark() {
  return (
    <svg className="mark" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="7" fill="none" stroke="var(--raised-2)" strokeWidth="2.5" />
      <path d="M9 2 A7 7 0 0 1 16 9" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
