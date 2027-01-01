// Stats: time per subject (with its top topics), and plans against what was
// done. Each subject keeps its colour; focus with no subject keeps the accent.

import { shareOut, type PlanReality, type SubjectTime } from '../stats/subjects';
import type { Subject } from '../study/subjects';
import { CountUp } from './Digits';
import { formatDuration, plural } from './format';
import { subjectName, subjectStyle } from './subjectStyle';

const TOP_TOPICS = 3;

export function BySubjectPanel(props: { rows: SubjectTime[]; subjects: Map<string, Subject>; rangeLabel: string; loaded: boolean }) {
  const { rows, subjects } = props;
  const total = rows.reduce((sum, r) => sum + r.focusedMs, 0);
  const max = Math.max(0, ...rows.map((r) => r.focusedMs));
  // Shared out from the total shown above, so the rows add up to it.
  const minutes = shareOut(rows.map((r) => r.focusedMs), Math.floor(total / 60_000));
  const shares = shareOut(rows.map((r) => r.focusedMs), 100);
  const tagged = rows.some((r) => r.subjectId);

  return (
    <section className="panel span-8" aria-labelledby="subjects-stats-title">
      <header className="panel-head">
        <h2 id="subjects-stats-title" className="panel-title">
          By subject
        </h2>
        <span className="panel-meta">Focus time {props.rangeLabel}</span>
      </header>
      {!props.loaded ? (
        <span className="skeleton wide" />
      ) : !tagged ? (
        <p className="empty">Choose a subject while you study, and your time per subject and topic appears here.</p>
      ) : (
        <ol className="subject-bars">
          {rows.map((r, i) => {
            const subject = r.subjectId ? subjects.get(r.subjectId) : undefined;
            const topics = r.topics.slice(0, TOP_TOPICS);
            return (
              <li key={r.subjectId ?? 'none'} style={subjectStyle(subject)} className={subject ? undefined : 'is-untagged'}>
                <span className="subject-bar-name">
                  <i className={`dot ${subject ? 'dot-subject' : 'dot-focus'}`} aria-hidden="true" />
                  {subjectName(subjects, r.subjectId)}
                </span>
                <span className="subject-bar-value num">
                  {formatDuration(minutes[i]! * 60_000)}
                  <span className="unit"> · {shares[i]}%</span>
                </span>
                <span className="subject-bar-track" aria-hidden="true">
                  <span style={{ width: max ? `${(r.focusedMs / max) * 100}%` : 0 }} />
                </span>
                <span className="subject-bar-topics">
                  {topics.length
                    ? topics.map((t) => `${t.topic} ${formatDuration(t.focusedMs)}`).join(' · ')
                    : `${plural(r.epochs, 'epoch')}${subject ? ', no topics named' : ''}`}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export function PlanRealityPanel(props: { reality: PlanReality; subjects: Map<string, Subject>; rangeLabel: string; loaded: boolean }) {
  const { reality, subjects } = props;
  const share = reality.planned ? reality.achieved / reality.planned : 0;

  return (
    <section className="panel span-4" aria-labelledby="plan-reality-title">
      <header className="panel-head">
        <h2 id="plan-reality-title" className="panel-title">
          Plan vs reality
        </h2>
        <span className="panel-meta">{props.rangeLabel}</span>
      </header>
      {!props.loaded ? (
        <span className="skeleton wide" />
      ) : reality.days === 0 ? (
        <p className="empty">Plan a day on the Timer screen, and how closely you followed your plans appears here.</p>
      ) : (
        <>
          <div className="completion">
            <div className="completion-head">
              <span>Planned epochs done</span>
              <span className="num completion-value">
                <CountUp value={Math.round(share * 100)} format={(n) => `${n}%`} />
              </span>
            </div>
            <div
              className="track"
              role="progressbar"
              aria-label="Planned epochs done"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(share * 100)}
            >
              <div className="fill fill-focus" style={{ clipPath: `inset(0 ${100 - share * 100}% 0 0 round 999px)` }} />
            </div>
            <div className="ends num">
              <span>
                {reality.achieved} of {plural(reality.planned, 'epoch')}
              </span>
              <span>
                {reality.daysDone} of {plural(reality.days, 'day')} fully done
              </span>
            </div>
          </div>
          <ol className="plan-bars">
            {reality.bySubject.map((p) => {
              const subject = subjects.get(p.subjectId);
              const extra = p.done - p.achieved;
              return (
                <li key={p.subjectId} style={subjectStyle(subject)}>
                  <span className="subject-bar-name">
                    <i className="dot dot-subject" aria-hidden="true" />
                    {subjectName(subjects, p.subjectId)}
                  </span>
                  <span className="num plan-bar-value">
                    {p.achieved} of {p.planned}
                    {extra > 0 && <span className="unit"> · +{extra} extra</span>}
                  </span>
                  <span className="plan-bar-track" aria-hidden="true">
                    <span style={{ width: `${(p.achieved / p.planned) * 100}%` }} />
                  </span>
                </li>
              );
            })}
          </ol>
          <Drift reality={reality} subjects={subjects} />
        </>
      )}
    </section>
  );
}

/** The subjects closest to and furthest from their plans, once there are two to compare. */
function Drift({ reality, subjects }: { reality: PlanReality; subjects: Map<string, Subject> }) {
  const rated = reality.bySubject
    .filter((p) => p.planned > 0)
    .map((p) => ({ ...p, share: p.achieved / p.planned }))
    .sort((a, b) => b.share - a.share || b.planned - a.planned);
  if (rated.length < 2) return null;
  const best = rated[0]!;
  const worst = rated[rated.length - 1]!;
  return (
    <dl className="kv">
      <div>
        <dt>Closest to plan</dt>
        <dd className="num">
          {subjectName(subjects, best.subjectId)} · {Math.round(best.share * 100)}%
        </dd>
      </div>
      <div>
        <dt>Furthest from plan</dt>
        <dd className="num">
          {subjectName(subjects, worst.subjectId)} · {Math.round(worst.share * 100)}%
        </dd>
      </div>
    </dl>
  );
}
