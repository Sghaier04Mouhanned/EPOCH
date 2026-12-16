import { useEffect, useRef, useState } from 'react';
import { computeWrap, type WrapData } from '../stats/wrap';
import type { Subject } from '../study/subjects';
import type { BrowserApp } from './browser';
import type { Loadable } from './useDaySessions';

export interface WrapResult {
  /** undefined when the year has fewer than MIN_WRAP_EPOCHS completed epochs. */
  wrap?: WrapData;
  /** Completed focus epochs in the year so far, for the "not enough yet" message. */
  epochs: number;
  subjects: Subject[];
}

/** The year's Wrapped, computed from everything stored in this browser. */
export function useWrap(app: BrowserApp, year: number, now: number): Loadable<WrapResult> {
  const [result, setResult] = useState<Loadable<WrapResult>>({ status: 'loading' });
  const [version, setVersion] = useState(0);
  // Recompute once a day at most while open; the clock's minute ticks don't matter here.
  const day = new Date(now).toDateString();
  // The app's clock, not Date.now(): the same moment the rest of the screen shows.
  const nowRef = useRef(now);
  nowRef.current = now;

  useEffect(() => app.watchHistory(() => setVersion((v) => v + 1)), [app]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await app.store.flush();
        const [sessions, plans, subjects] = await Promise.all([app.sessions.all(), app.plans.all(), app.subjects.all()]);
        if (cancelled) return;
        const at = nowRef.current;
        const from = new Date(year, 0, 1).getTime();
        const epochs = sessions.filter(
          (s) => s.phase === 'focus' && s.completed && s.startedAt >= from && s.startedAt < new Date(year + 1, 0, 1).getTime(),
        ).length;
        setResult({ status: 'ready', data: { wrap: computeWrap(sessions, plans, subjects, year, at), epochs, subjects } });
      } catch {
        if (!cancelled) setResult({ status: 'error' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [app, year, day, version]);

  return result;
}
