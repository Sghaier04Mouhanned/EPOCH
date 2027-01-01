// Settings > Subjects: add, rename, recolour, archive and restore. Subjects are
// archived rather than deleted, so past sessions keep their names and colours.
// No two active subjects share a colour: one already worn can't be picked.

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { BrowserApp } from '../app/browser';
import { useStudy } from '../app/useStudy';
import { daysUntil } from '../study/exams';
import { dayKey } from '../study/plans';
import {
  activeSubjects,
  cleanName,
  colourOwners,
  MAX_NAME,
  nameTaken,
  newSubject,
  nextColour,
  SUBJECT_COLOURS,
  type Subject,
} from '../study/subjects';
import { Section, useSavedStamp } from './SettingsSection';
import { subjectStyle } from './subjectStyle';

const COLOUR_NAMES = [
  'Teal',
  'Amber',
  'Rose',
  'Sky',
  'Green',
  'Orange',
  'Sand',
  'Steel',
  'Violet',
  'Magenta',
  'Red',
  'Cyan',
  'Lime',
  'Gold',
  'Brown',
  'Mauve',
];

export function SubjectsSection({ app }: { app: BrowserApp }) {
  const [saved, stamp] = useSavedStamp();
  const study = useStudy(app, dayKey(Date.now()));
  const subjects = study.status === 'ready' ? study.data.subjects : study.status === 'error' ? (study.lastGood?.subjects ?? []) : [];
  const active = activeSubjects(subjects);
  const archived = subjects.filter((s) => s.archived).sort((a, b) => a.name.localeCompare(b.name));
  const [adding, setAdding] = useState('');
  const [addError, setAddError] = useState<string>();

  const save = async (subject: Subject) => {
    await app.subjects.put(subject);
    app.historyChanged();
    stamp();
  };

  const add = async () => {
    const name = cleanName(adding);
    if (!name) return setAddError('Give the subject a name.');
    if (nameTaken(name, subjects)) return setAddError('There is already a subject with that name.');
    await save(newSubject(name, subjects, Date.now()));
    setAdding('');
    setAddError(undefined);
  };

  return (
    <Section
      id="subjects-title"
      title="Subjects"
      description="What you study. Each has a colour used on the timeline, in plans and in stats. Archiving hides a subject from plans but keeps its history."
      stamp={saved}
    >
      {active.length === 0 && <p className="empty">No subjects yet. Add one here, or while planning your day.</p>}
      {active.length > 0 && (
        <ul className="subject-list">
          {active.map((s) => (
            <SubjectRow key={s.id} subject={s} subjects={subjects} onSave={save} />
          ))}
        </ul>
      )}

      <div className="subject-add">
        <label htmlFor="subject-add" className="sr-only">
          New subject name
        </label>
        <input
          id="subject-add"
          className="field-control"
          placeholder="New subject, e.g. Biology"
          maxLength={MAX_NAME}
          value={adding}
          onChange={(e) => {
            setAdding(e.target.value);
            setAddError(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void add();
            }
          }}
          aria-invalid={Boolean(addError)}
          aria-describedby={addError ? 'subject-add-error' : undefined}
        />
        <button type="button" className="btn btn-secondary" onClick={() => void add()}>
          Add subject
        </button>
      </div>
      {addError && (
        <p id="subject-add-error" className="field-error">
          {addError}
        </p>
      )}

      {archived.length > 0 && (
        <details className="archived">
          <summary>Archived ({archived.length})</summary>
          <ul className="subject-list">
            {archived.map((s) => (
              <li key={s.id} className="subject-row is-archived" style={subjectStyle(s)}>
                <i className="dot dot-subject" aria-hidden="true" />
                <span className="subject-name-static">{s.name}</span>
                <button
                  type="button"
                  className="btn btn-text"
                  // Its old colour may be someone else's by now; then it takes a free one.
                  onClick={() => void save({ ...s, archived: false, colour: colourOwners(subjects).has(s.colour) ? nextColour(subjects) : s.colour })}
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

function SubjectRow(props: { subject: Subject; subjects: Subject[]; onSave: (s: Subject) => Promise<void> }) {
  const { subject } = props;
  const [name, setName] = useState(subject.name);
  const field = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [picking, setPicking] = useState(false);
  const nameId = `subject-${subject.id}-name`;
  const owners = colourOwners(props.subjects, subject.id);
  const toggle = useRef<HTMLButtonElement>(null);
  const shownColour = useRef(subject.colour);

  // A new colour: the dot fades to it (CSS) with a small pop.
  useEffect(() => {
    if (shownColour.current === subject.colour) return;
    shownColour.current = subject.colour;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    toggle.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }, { transform: 'scale(1)' }], {
      duration: 320,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    });
  }, [subject.colour]);

  // Renamed elsewhere (another tab, an import): the new name shows here, but never under someone typing.
  useEffect(() => {
    if (document.activeElement !== field.current) setName(subject.name);
  }, [subject.name]);

  const commitName = () => {
    const clean = cleanName(name);
    if (clean === subject.name) return setName(subject.name);
    if (!clean) {
      setError('A subject needs a name.');
      return setName(subject.name);
    }
    if (nameTaken(clean, props.subjects, subject.id)) {
      setError('Another subject already has that name.');
      return setName(subject.name);
    }
    setError(undefined);
    setName(clean);
    void props.onSave({ ...subject, name: clean });
  };

  return (
    <li className="subject-row" style={subjectStyle(subject)}>
      <button
        ref={toggle}
        type="button"
        className="swatch-pick colour-toggle"
        aria-expanded={picking}
        aria-label={`Colour: ${COLOUR_NAMES[subject.colour]}. Change`}
        title="Change colour"
        onClick={() => setPicking((p) => !p)}
      />
      <label htmlFor={nameId} className="sr-only">
        Name
      </label>
      <input
        ref={field}
        id={nameId}
        className="field-control subject-name"
        maxLength={MAX_NAME}
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setError(undefined);
        }}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setName(subject.name);
            setError(undefined);
          }
        }}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${nameId}-error` : undefined}
      />
      <ExamDate subject={subject} onSave={props.onSave} />
      <button type="button" className="btn btn-text" onClick={() => void props.onSave({ ...subject, archived: true })}>
        Archive
      </button>
      {error && (
        <p id={`${nameId}-error`} className="field-error subject-error">
          {error}
        </p>
      )}
      {picking && (
        <div className="swatches" role="radiogroup" aria-label={`Colour for ${subject.name}`}>
          {Array.from({ length: SUBJECT_COLOURS }, (_, c) => {
            const owner = owners.get(c);
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={subject.colour === c}
                aria-label={owner ? `${COLOUR_NAMES[c]}, used by ${owner.name}` : COLOUR_NAMES[c]}
                title={owner ? `Used by ${owner.name}` : COLOUR_NAMES[c]}
                className="swatch-pick"
                disabled={Boolean(owner)}
                // --i staggers the swatches as the picker opens.
                style={{ ...subjectStyle({ colour: c }), '--i': c } as CSSProperties}
                onClick={() => {
                  if (subject.colour !== c) void props.onSave({ ...subject, colour: c });
                  setPicking(false);
                }}
              />
            );
          })}
        </div>
      )}
    </li>
  );
}

/** Far enough for any exam, and it stops the year field at four digits. */
const LAST_DAY = '2099-12-31';

/** One exam date per subject: a button to add it, then the date, the days left and a way to clear it. */
function ExamDate(props: { subject: Subject; onSave: (s: Subject) => Promise<void> }) {
  const { subject } = props;
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const now = Date.now();
  const today = dayKey(now);
  const id = `subject-${subject.id}-exam`;
  const stored = subject.exam?.day ?? '';
  const [draft, setDraft] = useState(stored);

  // A date changed elsewhere (another tab, a passed exam) shows here, but never under someone typing.
  useEffect(() => {
    if (document.activeElement !== field.current) setDraft(stored);
  }, [stored]);

  // Typing goes a part at a time, through dates like the year 0002: those are neither saved nor
  // complained about until the field is left.
  const type = (day: string) => {
    setDraft(day);
    setError(undefined);
    if (day < today || day > LAST_DAY || day === stored) return;
    // Moving the date keeps when it was first set, so the time put toward the exam still counts.
    void props.onSave({ ...subject, exam: { day, setAt: subject.exam?.setAt ?? now } });
  };
  const leave = () => {
    // Another window took the focus: the field still has it here.
    if (document.activeElement === field.current) return;
    if (!draft) {
      setAdding(false);
      setDraft(stored);
    } else if (draft < today) setError('Pick today or a later day.');
    else if (draft > LAST_DAY) setError('Pick an earlier year.');
    else setAdding(false);
  };
  const clear = () => {
    setAdding(false);
    setDraft('');
    setError(undefined);
    if (!subject.exam) return;
    const next = { ...subject };
    delete next.exam;
    void props.onSave(next);
  };

  if (!subject.exam && !adding) {
    return (
      <button type="button" className="btn btn-text subject-exam" onClick={() => setAdding(true)}>
        Add exam date
      </button>
    );
  }
  const left = subject.exam ? daysUntil(subject.exam.day, now) : undefined;
  return (
    <>
      <span className="subject-exam">
        <label htmlFor={id} className="sr-only">
          Exam date for {subject.name}
        </label>
        <input
          ref={field}
          id={id}
          type="date"
          className="field-control num"
          min={today}
          max={LAST_DAY}
          value={draft}
          autoFocus={adding}
          onChange={(e) => type(e.target.value)}
          onBlur={leave}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {left !== undefined && left >= 0 && <span className="subject-exam-left num">{left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${left} days`}</span>}
        <button type="button" className="plan-remove" aria-label={`Clear the exam date for ${subject.name}`} title="Clear" onClick={clear}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </span>
      {error && (
        <p id={`${id}-error`} className="field-error subject-error">
          {error}
        </p>
      )}
    </>
  );
}
