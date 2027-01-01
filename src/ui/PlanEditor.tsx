// Edit a day's plan: rows of subject, optional topic and epochs. A subject is
// added with one tap on its chip, and new subjects can be made right here, so
// planning never sends you to Settings first.
// Epochs already done that day are counted against the rows as you edit, the
// same way the plan panel counts them, so changing a plan mid-day never
// hides what has been done.

import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { SessionRecord, Settings } from '../engine/pomodoro';
import { epochsSpanMs } from '../engine/schedule';
import type { BrowserApp } from '../app/browser';
import { MAX_EPOCHS, MAX_ITEMS, planProgress, type DayPlan } from '../study/plans';
import { byNearestExam, daysUntil, SOON_DAYS } from '../study/exams';
import { activeSubjects, cleanName, cleanTopic, MAX_NAME, MAX_TOPIC, nameTaken, newId, newSubject, type Subject } from '../study/subjects';
import { Dialog } from './Dialog';
import { formatDuration, formatTime, plural } from './format';
import { subjectName, subjectStyle } from './subjectStyle';

interface Row {
  key: string;
  subjectId: string;
  topic: string;
  epochs: number;
}

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Open a row from nothing, or fold it shut, so the list never jumps. The gap
 * above the row (or below it, for a first row) is folded in too.
 */
function slideRow(li: HTMLElement, direction: 'open' | 'fold'): Animation {
  const gap = parseFloat(getComputedStyle(li.parentElement!).rowGap) || 0;
  const edge = li.previousElementSibling ? 'marginTop' : 'marginBottom';
  const shut = { height: '0px', opacity: 0, [edge]: `${-gap}px` };
  const full = { height: `${li.offsetHeight}px`, opacity: 1, [edge]: '0px' };
  li.style.overflow = 'hidden';
  const a = direction === 'open'
    ? li.animate([shut, full], { duration: 260, easing: EASE })
    : li.animate([full, shut], { duration: 220, easing: EASE, fill: 'forwards' });
  a.onfinish = () => {
    if (direction === 'open') li.style.overflow = '';
  };
  return a;
}

// Existing rows keep their item id, so progress already made stays attached to them.
const rowsFrom = (plan: DayPlan | undefined, keepIds: boolean): Row[] =>
  (plan?.items ?? []).map((i) => ({ key: keepIds ? i.id : newId(), subjectId: i.subjectId, topic: i.topic ?? '', epochs: i.epochs }));

export function PlanEditor(props: {
  open: boolean;
  onClose: () => void;
  app: BrowserApp;
  day: string;
  dayLabel: string;
  isToday: boolean;
  plan: DayPlan | undefined;
  previous: DayPlan | undefined;
  /** "Same as yesterday" or "Same as Mon, Dec 1". */
  previousLabel: string;
  subjects: Subject[];
  suggestions: (subjectId: string) => string[];
  settings: Settings;
  completedInCycle: number;
  now: number;
  /** The planned day's sessions so far, counted against the rows being edited. */
  sessions: SessionRecord[];
}) {
  return (
    <Dialog open={props.open} onClose={props.onClose} title={`Plan for ${props.dayLabel}`} wide>
      <PlanForm {...props} />
    </Dialog>
  );
}

function PlanForm(props: Parameters<typeof PlanEditor>[0]) {
  const { app, subjects: stored } = props;
  const [rows, setRows] = useState<Row[]>(() => {
    return rowsFrom(props.plan, true);
  });
  // Subjects made in this dialog appear at once, before the stored list refreshes.
  const [made, setMade] = useState<Subject[]>([]);
  const subjects = [...stored, ...made.filter((m) => !stored.some((s) => s.id === m.id))];
  const byId = new Map(subjects.map((s) => [s.id, s]));
  const choices = activeSubjects(subjects);
  const [naming, setNaming] = useState<{ name: string; error?: string }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  /** The row whose removal is waiting for a second click. */
  const [confirming, setConfirming] = useState<string>();
  /** The row just added, whose topic field takes the focus. */
  const [added, setAdded] = useState<string>();
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const folding = useRef(new Set<string>());

  // The row just added opens from nothing.
  useLayoutEffect(() => {
    const li = added && list.current?.querySelector<HTMLElement>(`[data-row="${added}"]`);
    if (li && !reducedMotion()) slideRow(li, 'open');
  }, [added]);

  // The rows as a plan, credited with the day's epochs exactly as they will be once saved.
  const draft = (rs: Row[]): DayPlan => ({
    day: props.day,
    items: rs.map((r) => ({ id: r.key, subjectId: r.subjectId, topic: cleanTopic(r.topic), epochs: r.epochs })),
  });
  const progress = planProgress(draft(rows), props.sessions);

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = (subjectId: string) => {
    const key = newId();
    setRows((rs) => [...rs, { key, subjectId, topic: '', epochs: 2 }]);
    setAdded(key);
  };

  // Epochs that would stop counting toward the plan without this row (another row may take them).
  const orphaned = (key: string) =>
    planProgress(draft(rows.filter((r) => r.key !== key)), props.sessions).unplanned - progress.unplanned;
  const remove = (key: string) => {
    if (confirming !== key && orphaned(key) > 0) return setConfirming(key);
    setConfirming(undefined);
    const drop = () => {
      folding.current.delete(key);
      setRows((rs) => rs.filter((x) => x.key !== key));
    };
    // Fold the row shut first, then let it go.
    const li = list.current?.querySelector<HTMLElement>(`[data-row="${key}"]`);
    if (folding.current.has(key)) return;
    if (!li || reducedMotion()) return drop();
    folding.current.add(key);
    slideRow(li, 'fold').onfinish = drop;
  };

  const createSubject = async () => {
    if (!naming) return;
    const name = cleanName(naming.name);
    if (!name) return setNaming({ ...naming, error: 'Give the subject a name.' });
    if (nameTaken(name, subjects)) {
      const existing = subjects.find((s) => s.name.toLocaleLowerCase() === name.toLocaleLowerCase());
      return setNaming({ ...naming, error: `There is already a subject called ${existing?.name ?? name}.` });
    }
    const subject = newSubject(name, subjects, Date.now());
    try {
      await app.subjects.put(subject);
    } catch {
      return setNaming({ ...naming, error: "Couldn't save this in your browser. Try again." });
    }
    setMade((m) => [...m, subject]);
    addRow(subject.id);
    setNaming(undefined);
    app.historyChanged();
  };

  const save = async () => {
    setSaving(true);
    setError(undefined);
    const items = rows
      .filter((r) => subjects.some((s) => s.id === r.subjectId))
      .map((r) => {
        const topic = cleanTopic(r.topic);
        return topic ? { id: r.key, subjectId: r.subjectId, topic, epochs: r.epochs } : { id: r.key, subjectId: r.subjectId, epochs: r.epochs };
      });
    try {
      await app.plans.put({ day: props.day, items });
      app.historyChanged();
      props.onClose();
    } catch {
      setError("Couldn't save this plan in your browser. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const total = rows.reduce((sum, r) => sum + r.epochs, 0);
  const left = rows.reduce((sum, r) => sum + Math.max(0, r.epochs - (progress.done[r.key] ?? 0)), 0);
  const span = epochsSpanMs(left, props.completedInCycle, props.settings);

  return (
    <div className="plan-form">
      {rows.length === 0 && !naming && (
        <p className="empty">
          {choices.length
            ? 'Tap the subjects you want to cover today. Each gets a topic if you like, and a number of epochs.'
            : 'Start by naming your first subject, for example Math or History.'}
        </p>
      )}

      {rows.length > 0 && (
        <ul ref={list} className="plan-rows">
          {rows.map((r) => {
            const subject = subjects.find((s) => s.id === r.subjectId);
            const name = subjectName(byId, r.subjectId);
            const done = progress.done[r.key] ?? 0;
            const lost = confirming === r.key ? orphaned(r.key) : 0;
            return (
              <li key={r.key} data-row={r.key} className="plan-row" style={subjectStyle(subject)}>
                <i className="dot dot-subject" aria-hidden="true" />
                <span className="plan-row-name">
                  {name}
                  {subject?.archived && <span className="row-meta"> (archived)</span>}
                </span>
                <label className="sr-only" htmlFor={`${r.key}-topic`}>
                  Topic for {name} (optional)
                </label>
                <input
                  id={`${r.key}-topic`}
                  className="field-control"
                  placeholder="Any topic"
                  maxLength={MAX_TOPIC}
                  list={`${listId}-${r.subjectId}`}
                  value={r.topic}
                  autoFocus={r.key === added}
                  onChange={(e) => update(r.key, { topic: e.target.value })}
                />
                <datalist id={`${listId}-${r.subjectId}`}>
                  {props.suggestions(r.subjectId).map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                <div className="stepper" role="group" aria-label={`Epochs for ${name}`}>
                  <button type="button" onClick={() => update(r.key, { epochs: Math.max(1, r.epochs - 1) })} disabled={r.epochs <= 1} aria-label="One fewer epoch">
                    −
                  </button>
                  <output className="num" aria-live="polite">
                    {plural(r.epochs, 'epoch')}
                  </output>
                  <button type="button" onClick={() => update(r.key, { epochs: Math.min(MAX_EPOCHS, r.epochs + 1) })} disabled={r.epochs >= MAX_EPOCHS} aria-label="One more epoch">
                    +
                  </button>
                </div>
                <button
                  type="button"
                  className="plan-remove"
                  onClick={() => remove(r.key)}
                  aria-label={`Remove ${name}`}
                  aria-expanded={confirming === r.key}
                  title="Remove"
                >
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
                {lost > 0 ? (
                  <p className="plan-row-note is-warning" role="alert">
                    {plural(lost, 'epoch')} done today will count as off-plan without this row.
                    <button type="button" className="btn btn-text btn-small" onClick={() => remove(r.key)}>
                      Remove anyway
                    </button>
                    <button type="button" className="btn btn-text btn-small" onClick={() => setConfirming(undefined)}>
                      Keep it
                    </button>
                  </p>
                ) : (
                  done > 0 && (
                    <p className="plan-row-note num">
                      {done >= r.epochs ? `${done} done today, target met` : `${done} of ${r.epochs} done today`}
                    </p>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}

      {naming && (
        <div className="new-subject">
          <label htmlFor="new-subject-name" className="field-label">
            New subject
          </label>
          <div className="new-subject-row">
            <input
              id="new-subject-name"
              className="field-control"
              autoFocus
              maxLength={MAX_NAME}
              placeholder="e.g. Organic Chemistry"
              value={naming.name}
              onChange={(e) => setNaming({ ...naming, name: e.target.value, error: undefined })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void createSubject();
                }
              }}
              aria-invalid={Boolean(naming.error)}
              aria-describedby={naming.error ? 'new-subject-error' : undefined}
            />
            <button type="button" className="btn btn-secondary" onClick={() => void createSubject()}>
              Add subject
            </button>
            <button type="button" className="btn btn-text" onClick={() => setNaming(undefined)}>
              Cancel
            </button>
          </div>
          {naming.error && (
            <p id="new-subject-error" className="field-error">
              {naming.error}
            </p>
          )}
        </div>
      )}

      {/* One tap adds a subject; one already planned can be added again for another topic. */}
      {rows.length < MAX_ITEMS && !naming && (
        <div className="plan-add" role="group" aria-label="Add to the plan">
          {/* Subjects with the nearest exams come first; the choice is still yours. */}
          {byNearestExam(choices, props.now).map((s) => {
            const planned = rows.some((r) => r.subjectId === s.id);
            const left = s.exam ? daysUntil(s.exam.day, props.now) : -1;
            return (
              <button
                key={s.id}
                type="button"
                className={`chip${planned ? ' is-planned' : ''}${left >= 0 && left <= SOON_DAYS ? ' is-soon' : ''}`}
                style={subjectStyle(s)}
                onClick={() => addRow(s.id)}
                aria-label={`${planned ? `Add ${s.name} again, for another topic` : `Add ${s.name}`}${left >= 0 ? `, exam in ${plural(left, 'day')}` : ''}`}
              >
                <i className="dot dot-subject" aria-hidden="true" />
                {s.name}
                {left >= 0 && (
                  <small className="chip-exam num" aria-hidden="true">
                    {left === 0 ? 'exam today' : `exam in ${left} d`}
                  </small>
                )}
              </button>
            );
          })}
          <button type="button" className="chip chip-new" onClick={() => setNaming({ name: '' })}>
            {choices.length ? 'New subject' : 'Name a subject'}
          </button>
          {rows.length === 0 && props.previous && (
            <button type="button" className="btn btn-text plan-copy" onClick={() => setRows(rowsFrom(props.previous, false))}>
              {props.previousLabel}
            </button>
          )}
        </div>
      )}

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      <footer className="dialog-footer">
        <p className="plan-total num" aria-live="polite">
          {!total
            ? 'Nothing planned yet.'
            : left === total
              ? `${plural(total, 'epoch')} · ${formatDuration(span)} with breaks${props.isToday ? ` · done around ${formatTime(props.now + span)} if you start now` : ''}`
              : left === 0
                ? `${plural(total, 'epoch')} planned, all done.`
                : `${plural(total, 'epoch')} planned, ${left} left · ${formatDuration(span)} with breaks${props.isToday ? ` · done around ${formatTime(props.now + span)}` : ''}`}
        </p>
        <div className="controls">
          <button type="button" className="btn btn-text" onClick={props.onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving || Boolean(naming)}>
            {rows.length || props.plan ? 'Save plan' : 'Save'}
          </button>
        </div>
      </footer>
    </div>
  );
}
