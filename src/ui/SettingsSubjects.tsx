// Settings > Subjects: add, rename, recolour, archive and restore, with the
// time studied in each. Subjects are archived rather than deleted, so past
// sessions keep their names and colours. No two active subjects share a
// colour: one already worn can't be picked.

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { BrowserApp } from '../app/browser';
import type { Loadable } from '../app/useDaySessions';
import { latest, type Stored } from '../app/useStored';
import { timeBySubject } from '../stats/subjects';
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
  type Subject,
} from '../study/subjects';
import { formatDuration } from './format';
import { radioKeys } from './radioKeys';
import { SettingsPanel, useSavedStamp } from './SettingsParts';
import { subjectStyle } from './subjectStyle';

const COLOUR_NAMES = [
  'Teal',
  'Amber',
  'Pink',
  'Blue',
  'Green',
  'Orange',
  'Sand',
  'Slate',
  'Violet',
  'Magenta',
  'Red',
  'Cyan',
  'Lime',
  'Gold',
  'Brown',
  'Plum',
];
/** The picker runs through the rainbow from red, then the four quiet colours. */
const PICKER_ORDER = [10, 5, 1, 13, 12, 4, 0, 11, 3, 8, 9, 2, 15, 7, 14, 6];

export function SubjectSettings({ app, stored }: { app: BrowserApp; stored: Loadable<Stored> & { reload: () => void } }) {
  const [saved, stamp] = useSavedStamp();
  const data = latest(stored);
  const subjects = data?.subjects ?? [];
  const studied = new Map(timeBySubject(data?.sessions ?? []).map((r) => [r.subjectId, r.focusedMs]));
  const active = activeSubjects(subjects);
  const archived = subjects.filter((s) => s.archived).sort((a, b) => a.name.localeCompare(b.name));
  const [adding, setAdding] = useState('');
  const [addError, setAddError] = useState<string>();

  const [failed, setFailed] = useState(false);

  const save = async (subject: Subject) => {
    try {
      await app.subjects.put(subject);
      setFailed(false);
      app.historyChanged();
      stamp();
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  };

  // An archived subject leaves the list with the button that had the keyboard, which goes to where the subject went.
  const archive = useRef<HTMLElement>(null);
  const [justArchived, setJustArchived] = useState<string>();
  useEffect(() => {
    if (!justArchived || !subjects.some((s) => s.id === justArchived && s.archived)) return;
    archive.current?.focus();
    setJustArchived(undefined);
  }, [justArchived, subjects]);

  const add = async () => {
    const name = cleanName(adding);
    if (!name) return setAddError('Give the subject a name.');
    if (nameTaken(name, subjects)) return setAddError('There is already a subject with that name.');
    if (!(await save(newSubject(name, subjects, Date.now())))) return;
    setAdding('');
    setAddError(undefined);
  };

  return (
    <SettingsPanel
      title="Subjects"
      description="What you study. Each has a colour of its own on the timeline, in plans and in stats. Archiving one hides it from plans and keeps its history."
      stamp={saved}
    >
      {stored.status === 'error' && (
        <p className="notice notice-error" role="status">
          Your subjects couldn't be read from this browser.{' '}
          <button type="button" className="btn-inline" onClick={stored.reload}>
            Try again
          </button>
        </p>
      )}
      {stored.status === 'loading' && <span className="skeleton wide" />}
      {data && active.length === 0 && <p className="setting-desc">No subjects yet. Add one here, or while planning your day.</p>}
      {active.length > 0 && (
        <>
          <div className="subject-row subject-heads" aria-hidden="true">
            <span />
            <span>Subject</span>
            <span>Studied</span>
            <span>Exam</span>
          </div>
          <ul className="subject-list">
            {active.map((s) => (
              <SubjectRow
                key={s.id}
                subject={s}
                subjects={subjects}
                studiedMs={studied.get(s.id) ?? 0}
                onSave={save}
                onArchive={() => {
                  setJustArchived(s.id);
                  void save({ ...s, archived: true });
                }}
              />
            ))}
          </ul>
        </>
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
        <p id="subject-add-error" className="field-error" role="alert">
          {addError}
        </p>
      )}
      {failed && (
        <p className="notice notice-error" role="alert">
          That couldn't be saved in your browser. Try again.
        </p>
      )}

      {archived.length > 0 && (
        <details className="archived">
          <summary ref={archive}>Archived ({archived.length})</summary>
          <ul className="subject-list">
            {archived.map((s) => (
              <li key={s.id} className="subject-row is-archived" style={subjectStyle(s)}>
                <i className="dot dot-subject" aria-hidden="true" />
                <span className="subject-name-static">{s.name}</span>
                <span className="subject-studied num">
                  {formatDuration(studied.get(s.id) ?? 0)}
                  <span className="subject-studied-word"> studied</span>
                </span>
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
    </SettingsPanel>
  );
}

function SubjectRow(props: {
  subject: Subject;
  subjects: Subject[];
  studiedMs: number;
  onSave: (s: Subject) => Promise<unknown>;
  onArchive: () => void;
}) {
  const { subject } = props;
  const [name, setName] = useState(subject.name);
  const field = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [picking, setPicking] = useState(false);
  const nameId = `subject-${subject.id}-name`;
  const owners = colourOwners(props.subjects, subject.id);
  const toggle = useRef<HTMLButtonElement>(null);
  const shownColour = useRef(subject.colour);
  const swatches = useRef<HTMLDivElement>(null);

  // The open palette takes the keyboard, and gives it back to the dot when it closes.
  useEffect(() => {
    if (picking) swatches.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [picking]);
  const closePicker = () => {
    setPicking(false);
    toggle.current?.focus();
  };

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
      <span className="subject-studied num">
        {formatDuration(props.studiedMs)}
        <span className="subject-studied-word"> studied</span>
      </span>
      <ExamDate subject={subject} onSave={props.onSave} />
      <button type="button" className="btn btn-text subject-archive" aria-label={`Archive ${subject.name}`} onClick={props.onArchive}>
        Archive
      </button>
      {error && (
        <p id={`${nameId}-error`} className="field-error subject-error" role="alert">
          {error}
        </p>
      )}
      {picking && (
        <div
          ref={swatches}
          className="swatches"
          role="radiogroup"
          aria-label={`Colour for ${subject.name}`}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closePicker();
            // The arrows only look around; Enter or Space picks.
            else radioKeys(e, false);
          }}
        >
          {PICKER_ORDER.map((c, i) => {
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
                tabIndex={subject.colour === c ? 0 : -1}
                // --i staggers the swatches as the picker opens.
                style={{ ...subjectStyle({ colour: c }), '--i': i } as CSSProperties}
                onClick={() => {
                  if (subject.colour !== c) void props.onSave({ ...subject, colour: c });
                  closePicker();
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
function ExamDate(props: { subject: Subject; onSave: (s: Subject) => Promise<unknown> }) {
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
