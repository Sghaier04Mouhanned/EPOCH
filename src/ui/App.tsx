import { useEffect, useLayoutEffect, useState } from 'react';
import { elapsedMs, remainingMs } from '../engine/countdown';
import type { BrowserApp } from '../app/browser';
import { useTimer } from '../app/useTimer';
import { FOCUS_EXIT_MS, FocusOverlay, isFocusRunning } from './FocusOverlay';
import { usePresence } from './usePresence';
import { PHASE_LABEL, formatCountdown } from './format';
import { useRoute, type Screen } from './route';
import { SettingsScreen } from './SettingsScreen';
import { StatsScreen } from './StatsScreen';
import { TimerScreen } from './TimerScreen';
import { useWidth } from './useWidth';
import { WrappedRoute } from './WrappedRoute';

const SCREENS: { id: Screen; label: string; href: string }[] = [
  { id: 'timer', label: 'Timer', href: '#/' },
  { id: 'stats', label: 'Stats', href: '#/stats' },
  { id: 'settings', label: 'Settings', href: '#/settings' },
];

export function App({ app }: { app: BrowserApp }) {
  const snapshot = useTimer(app.store);
  const { screen, area, wrapped } = useRoute();
  const { state, now } = snapshot;

  // The tab title carries the countdown, so it can be read from another tab. At rest it names the screen.
  const place = wrapped ? 'Wrapped' : SCREENS.find((s) => s.id === screen)?.label;
  useEffect(() => {
    document.title =
      state.countdown.status === 'idle'
        ? `${place} · Epoch`
        : `${formatCountdown(remainingMs(state.countdown, now))} · ${PHASE_LABEL[state.phase]} · Epoch`;
  }, [state, now, place]);

  const focusRunning = isFocusRunning(state);
  const overlay = usePresence(focusRunning, FOCUS_EXIT_MS);

  // The underline under the current tab, which slides to a new one (placed again if the links' widths change).
  const [nav, navWidth] = useWidth<HTMLElement>();
  const [underline, setUnderline] = useState<{ left: number; width: number }>();
  useLayoutEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    setUnderline(link ? { left: link.offsetLeft, width: link.offsetWidth } : undefined);
  }, [screen, navWidth, nav]);

  return (
    <>
      {wrapped && !focusRunning && <WrappedRoute app={app} now={now} />}
      {overlay.mounted && <FocusOverlay store={app.store} state={state} now={now} leaving={overlay.leaving} />}
      <header className={focusRunning || wrapped ? 'topbar is-behind' : 'topbar'} inert={focusRunning || wrapped}>
        <div className="topbar-inner">
          <a className="wordmark" href="#/">
            <Mark
              progress={state.countdown.status === 'idle' ? undefined : elapsedMs(state.countdown, now) / state.countdown.durationMs}
              isBreak={state.phase !== 'focus'}
            />
            Epoch
          </a>
          <nav ref={nav} aria-label="Main">
            {SCREENS.map((s) => (
              <a key={s.id} href={s.href} aria-current={screen === s.id ? 'page' : undefined}>
                {s.label}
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
      <main className={focusRunning || wrapped ? 'canvas is-behind' : 'canvas'} inert={focusRunning || wrapped}>
        {/* A new screen rises into place. */}
        <div key={screen} className="screen">
          {screen === 'timer' && <TimerScreen app={app} snapshot={snapshot} />}
          {screen === 'stats' && <StatsScreen app={app} snapshot={snapshot} />}
          {screen === 'settings' && <SettingsScreen app={app} snapshot={snapshot} area={area} />}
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
