// Stats: the subjects studied, each a button that narrows the whole screen to
// it, and plans against what was done. Every subject keeps its colour; focus
// with no subject keeps the accent.

import { useState } from 'react';
import type { PlanReality, SubjectTime } from '../stats/subjects';
import type { Subject } from '../study/subjects';
import { CountUp } from './Digits';
import { formatDuration, plural } from './format';
import { subjectName, subjectStyle } from './subjectStyle';

/** Longer lists start with this many rows, and open to the rest. */
export const TOP_SUBJECTS = 6;
const TOP_PLANS = 5;

/** The first `top` rows, or all of them when asked for or when only one would be hidden. */
export const firstRows = <T,>(rows: T[], top: number, all: boolean) => (all || rows.length <= top + 1 ? rows : rows.slice(0, top));

export function SubjectList(props: {
  /** The rows to show, and how many there are in all. */
  rows: SubjectTime[];
  count: number;
  /** Each row's minutes and per cent, in whole numbers that add up to the total. */
  minutes: number[];
  shares: number[];
  subjects: Map<string, Subject>;
  /** The subject the screen is narrowed to; '' is focus with no subject. */
  only?: string;
  onPick: (id: string | undefined) => void;
  /** Left out when there is nothing to open or to close. */
  onOpen?: () => void;
}) {
  const { rows, count, subjects, only, onOpen } = props;

  return (
    <section className="by-subject" aria-labelledby="subjects-stats-title">
      <header className="panel-head">
        <h2 id="subjects-stats-title" className="panel-title">
          By subject
        </h2>
        {only === undefined ? (
          <span className="panel-meta">Pick one to see it alone</span>
        ) : (
          <button type="button" className="btn-inline panel-meta" onClick={() => props.onPick(undefined)}>
            Show all subjects
          </button>
        )}
      </header>
      <ol className={`picks${only === undefined ? '' : ' has-picked'}`}>
        {rows.map((r, i) => {
          const id = r.subjectId ?? '';
          return (
            <li key={id} style={subjectStyle(r.subjectId ? subjects.get(r.subjectId) : undefined)}>
              <button type="button" className="pick" aria-pressed={only === id} onClick={() => props.onPick(only === id ? undefined : id)}>
                <span className="pick-fill" style={{ width: `${props.shares[i]}%` }} aria-hidden="true" />
                <i className="dot dot-subject" aria-hidden="true" />
                <span className="pick-name">{subjectName(subjects, r.subjectId)}</span>
                <span className="num">{formatDuration(props.minutes[i]! * 60_000)}</span>
                <span className="pick-share num">{props.shares[i]}%</span>
                <span className="pick-topics num">
                  {r.topics.length ? r.topics.map((t) => `${t.topic} ${formatDuration(t.focusedMs)}`).join(' · ') : plural(r.epochs, 'epoch')}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {onOpen && (
        <button type="button" className="btn btn-text btn-small more-rows" onClick={onOpen}>
          {rows.length < count ? `Show all ${count}` : 'Show fewer'}
        </button>
      )}
    </section>
  );
}

export function PlanRealityPanel(props: { reality: PlanReality; subjects: Map<string, Subject>; only?: string; range: number }) {
  const { reality, subjects } = props;
  const [open, setOpen] = useState(false);
  // Narrowed to a subject the plans know, the figure is that subject's and its row stands out.
  const own = reality.bySubject.find((p) => p.subjectId === props.only);
  const { planned, achieved } = own ?? reality;
  const share = planned ? achieved / planned : 0;
  const top = firstRows(reality.bySubject, TOP_PLANS, open);
  // A picked subject further down takes the last place, so the panel keeps its height.
  const shown = own && !top.includes(own) ? [...top.slice(0, -1), own] : top;

  return (
    <section className="panel span-4" aria-labelledby="plan-reality-title">
      <header className="panel-head">
        <h2 id="plan-reality-title" className="panel-title">
          Plan vs reality
        </h2>
      </header>
      {reality.days === 0 ? (
        <p className="plan-none">Nothing was planned in the last {props.range} days.</p>
      ) : (
        <>
          <p className="plan-share">
            <b className="num">
              <CountUp value={Math.round(share * 100)} format={(n) => `${n}%`} />
            </b>{' '}
            of planned epochs done
          </p>
          <div className="track" role="progressbar" aria-label="Planned epochs done" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
            <div className="fill" style={{ clipPath: `inset(0 ${100 - share * 100}% 0 0 round 999px)`, ...subjectStyle(own && subjects.get(own.subjectId)) }} />
          </div>
          <p className="ends num">
            <span>
              {achieved} of {plural(planned, 'epoch')}
            </span>
            {!own && (
              <span>
                {reality.daysDone} of {plural(reality.days, 'day')} fully done
              </span>
            )}
          </p>
          <ol className={`plan-bars${own ? ' has-picked' : ''}`}>
            {shown.map((p) => {
              const extra = p.done - p.achieved;
              return (
                <li key={p.subjectId} style={subjectStyle(subjects.get(p.subjectId))} className={p === own ? 'is-picked' : undefined}>
                  <span className="plan-bar-name">
                    <i className="dot dot-subject" aria-hidden="true" />
                    <span>{subjectName(subjects, p.subjectId)}</span>
                  </span>
                  <span className="num">
                    {p.achieved} of {p.planned}
                    {extra > 0 && <span className="unit"> +{extra} extra</span>}
                  </span>
                  <span className="plan-bar-track" aria-hidden="true">
                    <span style={{ width: `${(p.achieved / p.planned) * 100}%` }} />
                  </span>
                </li>
              );
            })}
          </ol>
          {(open || shown.length < reality.bySubject.length) && (
            <button type="button" className="btn btn-text btn-small more-rows" onClick={() => setOpen((o) => !o)}>
              {open ? 'Show fewer' : `Show all ${reality.bySubject.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
