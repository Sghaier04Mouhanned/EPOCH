// Edit a day's plan: rows of subject, optional topic and epochs. New subjects
// can be made right here, so planning never sends you to Settings first.

import { useId, useState } from 'react';
import type { Settings } from '../engine/pomodoro';
import { epochsSpanMs } from '../engine/schedule';
import type { BrowserApp } from '../app/browser';
import { MAX_EPOCHS, MAX_ITEMS, type DayPlan } from '../study/plans';
import { activeSubjects, cleanName, cleanTopic, MAX_NAME, MAX_TOPIC, nameTaken, newId, newSubject, type Subject } from '../study/subjects';
import { Dialog } from './Dialog';
import { formatDuration, formatTime, plural } from './format';
import { subjectStyle } from './subjectStyle';

interface Row {
  key: string;
  subjectId: string;
  topic: string;
  epochs: number;
}

const NEW = '__new__';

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
  /** Completed epochs so far for each existing plan item, by id. */
  done: Record<string, number>;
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
  const choices = activeSubjects(subjects);
  const [naming, setNaming] = useState<{ rowKey: string; name: string; error?: string }>();
  const [saving, setSaving] = useState(false);
  const listId = useId();

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => {
    const first = choices[0];
    if (!first) {
      setNaming({ rowKey: '', name: '' });
      return;
    }
    setRows((rs) => [...rs, { key: newId(), subjectId: first.id, topic: '', epochs: 2 }]);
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
    await app.subjects.put(subject);
    setMade((m) => [...m, subject]);
    if (naming.rowKey) update(naming.rowKey, { subjectId: subject.id });
    else setRows((rs) => [...rs, { key: newId(), subjectId: subject.id, topic: '', epochs: 2 }]);
    setNaming(undefined);
    app.historyChanged();
  };

  const save = async () => {
    setSaving(true);
    const items = rows
      .filter((r) => subjects.some((s) => s.id === r.subjectId))
      .map((r) => {
        const topic = cleanTopic(r.topic);
        return topic ? { id: r.key, subjectId: r.subjectId, topic, epochs: r.epochs } : { id: r.key, subjectId: r.subjectId, epochs: r.epochs };
      });
    await app.plans.put({ day: props.day, items });
    app.historyChanged();
    setSaving(false);
    props.onClose();
  };

  const total = rows.reduce((sum, r) => sum + r.epochs, 0);
  const left = rows.reduce((sum, r) => sum + Math.max(0, r.epochs - (props.done[r.key] ?? 0)), 0);
  const span = epochsSpanMs(left, props.completedInCycle, props.settings);

  return (
    <div className="plan-form">
      {rows.length === 0 && !naming && (
        <p className="empty">
          {choices.length
            ? 'Add the subjects you want to cover, with a topic if you like, and how many epochs each.'
            : 'Start by naming your first subject, for example Math or History.'}
        </p>
      )}

      {rows.length > 0 && (
        <ul className="plan-rows">
          {rows.map((r, i) => {
            const subject = subjects.find((s) => s.id === r.subjectId);
            return (
              <li key={r.key} className="plan-row" style={subjectStyle(subject)}>
                <i className="dot dot-subject" aria-hidden="true" />
                <label className="sr-only" htmlFor={`${r.key}-subject`}>
                  Subject {i + 1}
                </label>
                <select
                  id={`${r.key}-subject`}
                  className="field-control"
                  value={r.subjectId}
                  onChange={(e) => {
                    if (e.target.value === NEW) setNaming({ rowKey: r.key, name: '' });
                    else update(r.key, { subjectId: e.target.value });
                  }}
                >
                  {subject?.archived && <option value={subject.id}>{subject.name} (archived)</option>}
                  {choices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value={NEW}>New subject…</option>
                </select>
                <label className="sr-only" htmlFor={`${r.key}-topic`}>
                  Topic for subject {i + 1} (optional)
                </label>
                <input
                  id={`${r.key}-topic`}
                  className="field-control"
                  placeholder="Topic (optional)"
                  maxLength={MAX_TOPIC}
                  list={`${listId}-${r.subjectId}`}
                  value={r.topic}
                  onChange={(e) => update(r.key, { topic: e.target.value })}
                />
                <datalist id={`${listId}-${r.subjectId}`}>
                  {props.suggestions(r.subjectId).map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                <div className="stepper" role="group" aria-label={`Epochs for subject ${i + 1}`}>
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
                <button type="button" className="btn btn-text plan-remove" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove ${subject?.name ?? 'row'}`}>
                  Remove
                </button>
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

      <div className="plan-actions">
        {rows.length < MAX_ITEMS && !naming && (
          <button type="button" className="btn btn-secondary" onClick={addRow}>
            {choices.length ? 'Add a subject' : 'Name a subject'}
          </button>
        )}
        {rows.length === 0 && props.previous && !naming && (
          <button type="button" className="btn btn-text" onClick={() => setRows(rowsFrom(props.previous, false))}>
            {props.previousLabel}
          </button>
        )}
      </div>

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
