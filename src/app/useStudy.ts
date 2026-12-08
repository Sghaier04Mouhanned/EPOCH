import { useEffect, useState } from 'react';
import { dayKey, type DayPlan } from '../study/plans';
import type { Subject } from '../study/subjects';
import type { BrowserApp } from './browser';
import type { Loadable } from './useDaySessions';

export interface StudyData {
  subjects: Subject[];
  /** The plan for `day`, if one was made. */
  plan?: DayPlan;
  /** Plans for the `daysBack` days before `day` (60 by default), for "same as yesterday", suggestions and stats. */
  recentPlans: DayPlan[];
}

function daysBefore(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() - n);
  return dayKey(d.getTime());
}

/** Subjects and the day's plan, refetched whenever stored data changes in any tab. */
export function useStudy(app: BrowserApp, day: string, daysBack = 60): Loadable<StudyData> & { reload: () => void } {
  const [result, setResult] = useState<Loadable<StudyData>>({ status: 'loading' });
  const [version, setVersion] = useState(0);

  useEffect(() => app.watchHistory(() => setVersion((v) => v + 1)), [app]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [subjects, plans] = await Promise.all([
          app.subjects.all(),
          app.plans.between(daysBefore(day, daysBack), day),
        ]);
        if (cancelled) return;
        setResult({
          status: 'ready',
          data: { subjects, plan: plans.find((p) => p.day === day), recentPlans: plans.filter((p) => p.day < day) },
        });
      } catch {
        if (!cancelled) setResult((prev) => ({ status: 'error', lastGood: prev.status === 'ready' ? prev.data : undefined }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [app, day, daysBack, version]);

  return { ...result, reload: () => setVersion((v) => v + 1) };
}
