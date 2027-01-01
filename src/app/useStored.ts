import { useEffect, useState } from 'react';
import type { StoredSession } from '../storage/sessions';
import type { DayPlan } from '../study/plans';
import type { Subject } from '../study/subjects';
import type { BrowserApp } from './browser';
import type { Loadable } from './useDaySessions';

export interface Stored {
  /** Oldest first. */
  sessions: StoredSession[];
  subjects: Subject[];
  /** Oldest day first. */
  plans: DayPlan[];
}

/** Everything stored in this browser, read together and again whenever it changes in any tab. */
export function useStored(app: BrowserApp): Loadable<Stored> & { reload: () => void } {
  const [result, setResult] = useState<Loadable<Stored>>({ status: 'loading' });
  const [version, setVersion] = useState(0);

  useEffect(() => app.watchHistory(() => setVersion((v) => v + 1)), [app]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Wait for writes already under way (e.g. a session that ended while the page was closed).
        await app.store.flush();
        const [sessions, subjects, plans] = await Promise.all([app.sessions.all(), app.subjects.all(), app.plans.all()]);
        if (!cancelled) setResult({ status: 'ready', data: { sessions, subjects, plans } });
      } catch {
        if (!cancelled) setResult((prev) => ({ status: 'error', lastGood: latest(prev) }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [app, version]);

  return { ...result, reload: () => setVersion((v) => v + 1) };
}

/** What was last read, if anything has been. */
export const latest = <T>(l: Loadable<T>): T | undefined => (l.status === 'ready' ? l.data : l.status === 'error' ? l.lastGood : undefined);
