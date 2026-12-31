// The countdown's progress bar, drawn as the whole cycle: each focus session
// and break to scale, the current one taller and filling. The one a session
// has just finished in gets a passing light.

import { cyclePhases } from '../engine/schedule';
import type { PomodoroState, Settings } from '../engine/pomodoro';
import { PHASE_LABEL } from './format';

export function CycleBar(props: { state: PomodoroState; settings: Settings; progress: number; finishing: boolean }) {
  const { state, settings, progress, finishing } = props;
  const phases = cyclePhases(state, settings);
  const current = phases.findIndex((p) => p.status === 'current');

  return (
    <div
      className="cyclebar"
      role="progressbar"
      aria-label={`${PHASE_LABEL[state.phase]} progress`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
    >
      {phases.map((p, i) => {
        const filled = p.status === 'done' ? 1 : p.status === 'current' ? progress : 0;
        const finished = finishing && i === current - 1;
        return (
          <span
            key={i}
            className={`cyclebar-seg is-${p.status}${p.phase === 'focus' ? '' : ' is-break'}${finished ? ' is-finishing' : ''}`}
            style={{ flexGrow: p.durationMs }}
          >
            <i style={{ transform: `scaleX(${filled})` }} />
          </span>
        );
      })}
    </div>
  );
}
