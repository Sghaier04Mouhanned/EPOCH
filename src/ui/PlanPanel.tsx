// Today's plan beside the countdown. Each row is something you can choose to
// study; the choice is yours and the timer never switches on its own. Rows
// show where they stand (studying now, up next, done), and a subject that is
// not in the plan can be picked too.

import { useId, useState } from 'react';
import type { StudyTarget } from '../engine/pomodoro';
import type { BrowserApp } from '../app/browser';
import { startOfDay } from '../stats/day';
import { SOON_DAYS, type ExamRun, type UpcomingExam } from '../study/exams';
import type { DayPlan, PlanItem, PlanProgress } from '../study/plans';
import { activeSubjects, cleanTopic, MAX_TOPIC, newId, topicKey, type Subject } from '../study/subjects';
import { Dialog } from './Dialog';
import { Rolling } from './Digits';
import { ExamRunUp } from './ExamRunUp';
import { formatDuration, plural } from './format';
import { studyLabel, subjectName, subjectStyle } from './subjectStyle';
import { useChange } from './useChange';

const monthDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

const sameItem = (target: StudyTarget | undefined, subjectId: string, topic: string | undefined) =>
  target?.subjectId === subjectId && topicKey(target.topic) === topicKey(topic);

export function PlanPanel(props: {
  app: BrowserApp;
  plan: DayPlan | undefined;
  progress: PlanProgress;
  subjects: Subject[];
  target: StudyTarget | undefined;
  loading: boolean;
  onEdit: () => void;
  suggestions: (subjectId: string) => string[];
  /** "2 epochs left · about 55 m", or "Plan done" when every row is complete. */
  remaining: string;
  /** The row suggested next, marked "Up next". */
  next: PlanItem | undefined;
  /** The latest earlier plan, offered as a one-tap start for an empty day. */
  previous: DayPlan | undefined;
  /** "Same as yesterday" or "Same as Mon, Dec 1". */
  previousLabel: string;
  day: string;
  /** The nearest exams (at most two), with the focus time put toward each and its run-up. */
  exams: (UpcomingExam & { focusedMs: number; run: ExamRun })[];
  now: number;
}) {
  const { app, plan, progress, target } = props;
  const byId = new Map(props.subjects.map((s) => [s.id, s]));
  const items = plan?.items ?? [];
  const inPlan = items.some((i) => sameItem(target, i.subjectId, i.topic));
  const [picking, setPicking] = useState(false);

  const rows = items.map((item) => {
    const done = progress.done[item.id] ?? 0;
    const current = sameItem(target, item.subjectId, item.topic);
    const finished = done >= item.epochs;
    const status = current ? 'Studying now' : finished ? 'Done' : props.next?.id === item.id ? 'Up next' : undefined;
    return { item, done, current, finished, status };
  });
  // Rows that just finished or changed status, against the last snapshot. Nothing animates
  // while the plan loads, so rows already done when the screen opens just sit there.
  const change = useChange(props.loading || !plan ? undefined : rows.map((r) => `${r.item.id}=${r.finished ? 1 : 0}${r.status ?? ''}`).join('|'), 0);
  const before = change.previous ? new Map(change.previous.split('|').map((s) => s.split('=') as [string, string])) : undefined;
  // Epochs done per row against the last count: the pips just filled pop in.
  const doneChange = useChange(props.loading || !plan ? undefined : rows.map((r) => `${r.item.id}:${r.done}`).join('|'), 0);
  const doneBefore = doneChange.previous
    ? new Map(doneChange.previous.split('|').map((s) => [s.slice(0, s.lastIndexOf(':')), Number(s.slice(s.lastIndexOf(':') + 1))]))
    : undefined;

  const choose = (next: StudyTarget | undefined) => app.store.setTarget(next);
  // Copy the earlier plan as today's, with fresh row ids; it can be edited after.
  const copyPrevious = async () => {
    if (!props.previous) return;
    const usable = props.previous.items.filter((i) => byId.get(i.subjectId)?.archived === false);
    await app.plans.put({ day: props.day, items: usable.map((i) => ({ ...i, id: newId() })) });
    app.historyChanged();
  };
  const canCopy = Boolean(props.previous?.items.some((i) => byId.get(i.subjectId)?.archived === false));

  return (
    <section className="panel plan" aria-labelledby="plan-title">
      <header className="panel-head">
        <h2 id="plan-title" className="panel-title">
          Today’s plan
        </h2>
        {items.length > 0 && (
          <span className="panel-meta num">
            <Rolling value={progress.achieved} /> of {plural(progress.planned, 'epoch')}
          </span>
        )}
      </header>

      {!props.loading && props.exams.length > 0 && (
        <ul className="exams" aria-label="Exams coming up">
          {props.exams.map((e) => {
            const since = e.since === startOfDay(props.now) ? 'today' : `since ${monthDay.format(e.since)}`;
            return (
              <li key={e.subject.id} className={`exam${e.daysLeft <= SOON_DAYS ? ' is-soon' : ''}`} style={subjectStyle(e.subject)}>
                <i className="dot dot-subject" aria-hidden="true" />
                <span className="exam-what">{e.subject.name} exam</span>
                <span className="exam-when num">{e.daysLeft === 0 ? 'Today' : e.daysLeft === 1 ? 'Tomorrow' : `in ${e.daysLeft} days`}</span>
                <span className="exam-sub num">
                  {monthDay.format(new Date(`${e.day}T12:00:00`))} ·{' '}
                  {e.focusedMs > 0 ? `${formatDuration(e.focusedMs)} studied ${since}` : 'nothing studied yet'}
                </span>
                <ExamRunUp run={e.run} daysLeft={e.daysLeft} />
              </li>
            );
          })}
        </ul>
      )}

      {props.loading ? (
        <ul className="rows" aria-busy="true">
          {[0, 1].map((i) => (
            <li key={i} className="row-card">
              <span className="skeleton wide" />
            </li>
          ))}
        </ul>
      ) : items.length === 0 ? (
        <div className="plan-empty">
          <p>Plan your day: the subjects you will cover, a topic for each if you like, and how many epochs.</p>
          <div className="plan-empty-actions">
            <button type="button" className="btn btn-primary" onClick={props.onEdit}>
              Plan today
            </button>
            {canCopy && (
              <button type="button" className="btn btn-secondary" onClick={() => void copyPrevious()}>
                {props.previousLabel}
              </button>
            )}
          </div>
        </div>
      ) : (
        <ul className="rows" aria-label="Choose what to study">
          {rows.map(({ item, done, current, finished, status }) => {
            const subject = byId.get(item.subjectId);
            const state = current ? ' is-current' : finished ? ' is-done' : status ? ' is-next' : '';
            const was = before?.get(item.id);
            const justDone = finished && was?.startsWith('0') === true;
            const newStatus = was !== undefined && was.slice(1) !== (status ?? '');
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`row-card plan-item${state}${justDone ? ' just-done' : ''}`}
                  style={subjectStyle(subject)}
                  aria-pressed={current}
                  onClick={() => choose(current ? undefined : { subjectId: item.subjectId, topic: item.topic })}
                >
                  <i className="dot dot-subject" aria-hidden="true" />
                  <span className="row-main">
                    <span className="row-label">{subjectName(byId, item.subjectId)}</span>
                    <span className="row-sub">
                      {item.topic ?? 'Any topic'}
                      {status && (
                        <span key={status} className={`plan-status${newStatus ? ' enters' : ''}`}>
                          {' '}
                          · {status}
                        </span>
                      )}
                    </span>
                  </span>
                  {finished ? (
                    <span className="plan-check num" aria-label={`${done} of ${plural(item.epochs, 'epoch')} done`}>
                      <svg viewBox="0 0 16 16" width="14" height="14" className={justDone ? 'draws' : undefined} aria-hidden="true">
                        <path
                          d="M3.5 8.5l3 3 6-7"
                          pathLength={1}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>
                        {/* The check replaces the pips as the row finishes, so its count rolls in from new. */}
                        {justDone ? <span className="rolling rolls">{done}</span> : <Rolling value={done} />}/{item.epochs}
                      </span>
                    </span>
                  ) : (
                    <span className="pips" aria-label={`${done} of ${plural(item.epochs, 'epoch')} done`}>
                      {Array.from({ length: item.epochs }, (_, k) => {
                        const wasDone = doneBefore?.get(item.id);
                        const pops = wasDone !== undefined && k >= wasDone && k < done;
                        return <i key={k} className={k < done ? `pip is-filled${pops ? ' pops' : ''}` : 'pip'} aria-hidden="true" />;
                      })}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {items.length > 0 && (
        <p className="plan-summary num">
          {props.remaining}
          {!target && props.next && <span className="plan-hint">Pick a row to tag your next epoch with it.</span>}
        </p>
      )}

      {target && !inPlan && (
        <p className="off-plan" style={subjectStyle(byId.get(target.subjectId))}>
          <i className="dot dot-subject" aria-hidden="true" />
          <span className="off-plan-what">
            Studying {studyLabel(byId.get(target.subjectId), target.topic)}, not in the plan
          </span>
          <button type="button" className="btn btn-text btn-small" onClick={() => choose(undefined)}>
            Clear
          </button>
        </p>
      )}

      {/* One line, the same whatever is chosen, so the panel never shifts under the pointer. */}
      <div className="plan-links">
        {items.length > 0 && (
          <button type="button" className="btn btn-secondary" onClick={props.onEdit}>
            Edit plan
          </button>
        )}
        {props.subjects.some((s) => !s.archived) && (
          <button type="button" className="btn btn-text" onClick={() => setPicking(true)}>
            {items.length ? 'Other subject' : 'Study without a plan'}
          </button>
        )}
      </div>

      <Dialog open={picking} onClose={() => setPicking(false)} title="What are you studying?">
        <TargetForm
          subjects={activeSubjects(props.subjects)}
          initial={target}
          suggestions={props.suggestions}
          onCancel={() => setPicking(false)}
          onChoose={(next) => {
            choose(next);
            setPicking(false);
          }}
        />
      </Dialog>
    </section>
  );
}

function TargetForm(props: {
  subjects: Subject[];
  initial: StudyTarget | undefined;
  suggestions: (subjectId: string) => string[];
  onCancel: () => void;
  /** A target, or undefined for "no subject". */
  onChoose: (target: StudyTarget | undefined) => void;
}) {
  // What is being studied now, unless its subject has been archived and can't be picked any more.
  const initial = props.subjects.some((s) => s.id === props.initial?.subjectId) ? props.initial : undefined;
  const [subjectId, setSubjectId] = useState(initial?.subjectId ?? props.subjects[0]?.id ?? '');
  const [topic, setTopic] = useState(initial?.topic ?? '');
  const listId = useId();

  return (
    <form
      className="target-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!subjectId) return;
        const clean = cleanTopic(topic);
        props.onChoose(clean ? { subjectId, topic: clean } : { subjectId });
      }}
    >
      <div className="field">
        <label htmlFor="target-subject">Subject</label>
        <select id="target-subject" className="field-control" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
          {props.subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="target-topic">Topic (optional)</label>
        <input
          id="target-topic"
          className="field-control"
          maxLength={MAX_TOPIC}
          list={listId}
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
        />
        <datalist id={listId}>
          {props.suggestions(subjectId).map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>
      <footer className="dialog-footer">
        {props.initial ? (
          <button type="button" className="btn btn-text" onClick={() => props.onChoose(undefined)}>
            No subject
          </button>
        ) : (
          <span />
        )}
        <div className="controls">
          <button type="button" className="btn btn-text" onClick={props.onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Study this
          </button>
        </div>
      </footer>
    </form>
  );
}
