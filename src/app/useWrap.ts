import { useEffect, useRef, useState } from 'react';
import { computeWrap, wrapEpochs, type WrapData } from '../stats/wrap';
import { yearShape, type YearShape } from '../stats/year';
import type { Subject } from '../study/subjects';
import type { BrowserApp } from './browser';
import type { Loadable } from './useDaySessions';

export interface WrapResult {
  /** undefined when the year has fewer than MIN_WRAP_EPOCHS completed epochs. */
  wrap?: WrapData;
  /** What its cards draw; there when `wrap` is. */
  shape?: YearShape;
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
        const wrap = computeWrap(sessions, plans, subjects, year, at);
        setResult({
          status: 'ready',
          data: { wrap, shape: wrap && yearShape(sessions, year, at, wrap.topTopic), epochs: wrapEpochs(sessions, year), subjects },
        });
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
