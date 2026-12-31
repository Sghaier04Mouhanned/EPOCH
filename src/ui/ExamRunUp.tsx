// The days from setting an exam's date to the exam itself: days studied stand
// up in the subject's colour, the ones left wait in grey, and the exam is the
// outlined place at the end.

import type { CSSProperties } from 'react';
import type { ExamRun } from '../study/exams';
import { plural } from './format';

/** The shortest a studied day is drawn, so a few minutes still show. */
const MIN_HEIGHT = 0.25;

export function ExamRunUp({ run, daysLeft }: { run: ExamRun; daysLeft: number }) {
  const { bars } = run;
  if (bars.length < 2) return null; // nothing to see in a day
  const most = Math.max(...bars.map((b) => b.focusedMs));
  const unit = run.daysPerBar === 1 ? '' : ` Each bar is ${plural(run.daysPerBar / 7, 'week')}.`;
  const label = `Studied on ${run.studiedDays} of ${plural(run.daysSoFar, 'day')} so far, ${plural(daysLeft, 'day')} to go.${unit}`;

  return (
    <div className="exam-run" role="img" aria-label={label} title={label} style={{ '--n': bars.length + 1 } as CSSProperties}>
      {bars.map((b, i) => (
        <i
          key={i}
          className={b.focusedMs ? 'is-studied' : b.ahead ? 'is-ahead' : undefined}
          style={{ '--i': i, height: b.focusedMs ? `${Math.max(MIN_HEIGHT, b.focusedMs / most) * 100}%` : undefined } as CSSProperties}
        />
      ))}
      <i className="is-exam" style={{ '--i': bars.length } as CSSProperties} />
    </div>
  );
}
