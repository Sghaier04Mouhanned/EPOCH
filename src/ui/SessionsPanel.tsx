// The day's sessions, today or up to six days back, each one open to fix: a
// subject or topic it should have had, or deleted outright. Time studied away
// from the timer can be added as a session. A phase still counting is never
// touched; it isn't a session until it ends.

import { useEffect, useId, useRef, useState } from 'react';
import type { Phase, StudyTarget } from '../engine/pomodoro';
import type { BrowserApp } from '../app/browser';
import type { DayHistory, Loadable } from '../app/useDaySessions';
import type { TimerSnapshot } from '../app/timerStore';
import { addDays, startOfDay } from '../stats/day';
import type { StoredSession } from '../storage/sessions';
import { addedSession, freeStart, MAX_ADDED_MINUTES, retarget, timeValue, type AddedCheck } from '../study/sessionEdits';
import { activeSubjects, MAX_TOPIC, type Subject } from '../study/subjects';
import { Dialog } from './Dialog';
import { PHASE_LABEL, formatDuration, formatTime } from './format';
import { studyLabel, subjectStyle } from './subjectStyle';
import { useFlip } from './useFlip';
import { usePageSlide } from './usePageSlide';

const LIST_LIMIT = 5;
/** How far back the arrows go: a week, today included. */
const DAYS_BACK = 6;
const MINUTE = 60_000;
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

type Editing = { kind: 'add'; day: number } | { kind: 'edit'; session: StoredSession };
type Live = { phase: Phase; startedAt: number };

function dayName(t: number, now: number): string {
  const back = Math.round((startOfDay(now) - startOfDay(t)) / 86_400_000);
  return back === 0 ? 'Today' : back === 1 ? 'Yesterday' : shortDay.format(t);
}

const sessionLabel = (s: StoredSession, byId: Map<string, Subject>) =>
  s.phase === 'focus' ? studyLabel(s.subjectId ? byId.get(s.subjectId) : undefined, s.topic, 'Focus') : PHASE_LABEL[s.phase];

export function SessionsPanel(props: {
  app: BrowserApp;
  snapshot: TimerSnapshot;
  history: Loadable<DayHistory>;
  subjects: Subject[];
  byId: Map<string, Subject>;
  suggestions: (subjectId: string) => string[];
}) {
  const { app, snapshot, history, byId } = props;
  const { state, settings, now } = snapshot;
  const [back, setBack] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<Editing>();
  const [open, setOpen] = useState(false);
  // Keys the form, so each opening starts from the session as it is now.
  const [opened, setOpened] = useState(0);
  /** The session just saved, to bring into view once the list has it. */
  const [reveal, setReveal] = useState<string>();
  // A session just finished or stopped opens in at the top; the rest slide down. Another day is just shown.
  const list = useRef<HTMLUListElement>(null);
  useFlip(list, back);
  // Another day's list slides in from the side it lies on.
  const page = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const slide = usePageSlide(page, ghost);

  const data = history.status === 'ready' ? history.data : history.status === 'error' ? history.lastGood : undefined;
  const dayStart = addDays(startOfDay(now), -back);
  const dayEnd = addDays(dayStart, 1);
  const recent = data?.recent ?? [];
  const newestFirst = recent.filter((s) => s.startedAt >= dayStart && s.startedAt < dayEnd).reverse();
  const shown = showAll ? newestFirst : newestFirst.slice(0, LIST_LIMIT);
  const focusedMs = newestFirst.reduce((sum, s) => sum + (s.phase === 'focus' ? s.actualMs : 0), 0);
  const c = state.countdown;
  const live: Live | undefined = c.status === 'idle' ? undefined : { phase: state.phase, startedAt: c.startedAt };

  // A session added further down than the list shows would seem not to have been added: open the list to it.
  const revealAt = reveal === undefined ? -1 : newestFirst.findIndex((s) => s.id === reveal);
  useEffect(() => {
    if (revealAt < 0) return;
    if (revealAt >= LIST_LIMIT && !showAll) return setShowAll(true);
    list.current?.children[revealAt]?.scrollIntoView({ block: 'nearest' });
    setReveal(undefined);
  }, [revealAt, showAll]);

  const step = (by: number) => {
    const next = Math.min(DAYS_BACK, Math.max(0, back + by));
    if (next === back) return;
    slide(by > 0 ? -1 : 1);
    setBack(next);
    setShowAll(false);
  };
  const openDialog = (next: Editing) => {
    setEditing(next);
    setOpened((n) => n + 1);
    setOpen(true);
  };
  const close = () => setOpen(false);

  const title =
    editing?.kind === 'edit'
      ? editing.session.phase !== 'focus'
        ? PHASE_LABEL[editing.session.phase]
        : editing.session.added
          ? 'Added session'
          : 'Focus session'
      : 'Add a session';

  return (
    <section className="panel sessions" aria-labelledby="sessions-title">
      <header className="panel-head">
        <h2 id="sessions-title" className="panel-title">
          Sessions
        </h2>
        <div className="day-step">
          <button type="button" aria-label="Earlier day" aria-disabled={back >= DAYS_BACK} onClick={() => step(1)}>
            <Chevron left />
          </button>
          <span aria-live="polite">{dayName(dayStart, now)}</span>
          <button type="button" aria-label="Later day" aria-disabled={back === 0} onClick={() => step(-1)}>
            <Chevron />
          </button>
        </div>
      </header>

      <div className="day-view">
        <div ref={page} className="day-page">
          {history.status === 'loading' ? (
            <ul className="session-list" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className="session-item">
                  <span className="session">
                    <span className="skeleton wide" />
                  </span>
                </li>
              ))}
            </ul>
          ) : shown.length === 0 ? (
            <p className="empty">
              {back === 0
                ? 'No sessions yet today. Each one you finish or stop appears here and on the timeline.'
                : 'No sessions on this day. Add one if you studied away from Epoch.'}
            </p>
          ) : (
            <ul ref={list} className={`session-list${showAll ? ' is-all' : ''}`}>
              {shown.map((s) => {
                const subject = s.subjectId ? byId.get(s.subjectId) : undefined;
                return (
                  <li key={s.id} data-flip={s.id} className="session-item">
                    <button
                      type="button"
                      className="session"
                      style={subjectStyle(subject)}
                      aria-haspopup="dialog"
                      onClick={() => openDialog({ kind: 'edit', session: s })}
                    >
                      <span className="session-phase">
                        <i className={`dot ${s.phase !== 'focus' ? 'dot-break' : subject ? 'dot-subject' : 'dot-focus'}`} aria-hidden="true" />
                        <span className="session-what">
                          {sessionLabel(s, byId)}
                          {s.added && <span className="session-tag">Added</span>}
                        </span>
                      </span>
                      <span className="session-time num">
                        {formatTime(s.startedAt)}–{formatTime(s.endedAt)}
                      </span>
                      <span className="session-length num">
                        {formatDuration(s.actualMs)}
                        {!s.completed && <span className="session-note">stopped early</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {newestFirst.length > LIST_LIMIT && (
            <button type="button" className="btn btn-text btn-small sessions-more" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Show fewer' : `Show all ${newestFirst.length}`}
            </button>
          )}
        </div>
        <div ref={ghost} className="day-page day-ghost" aria-hidden="true" inert />
      </div>

      <footer className="sessions-foot">
        <span className="panel-meta num">{focusedMs ? `${formatDuration(focusedMs)} focused` : ''}</span>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={!data}
          aria-haspopup="dialog"
          onClick={() => openDialog({ kind: 'add', day: dayStart })}
        >
          Add a session
        </button>
      </footer>

      <Dialog open={open} onClose={close} title={title}>
        {editing && (
          <SessionForm
            key={opened}
            editing={editing}
            subjects={props.subjects}
            byId={byId}
            suggestions={props.suggestions}
            defaultTarget={state.target}
            defaultMinutes={settings.focusMinutes}
            now={now}
            sessions={recent}
            live={live}
            onClose={close}
            onSave={async (old, next) => {
              if (old) await app.sessions.replace(old.id, next);
              else await app.sessions.put(next);
              setReveal(next.id);
              app.historyChanged();
            }}
            onDelete={async (s) => {
              await app.sessions.remove(s.id);
              app.historyChanged();
            }}
          />
        )}
      </Dialog>
    </section>
  );
}

function Chevron({ left }: { left?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d={left ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function problemText(check: Exclude<AddedCheck, { ok: true }>, now: number, byId: Map<string, Subject>): string {
  switch (check.problem) {
    case 'time':
      return 'Give a start time.';
    case 'length':
      return `A session runs from 1 to ${MAX_ADDED_MINUTES} minutes.`;
    case 'nextDay':
      return 'The session has to end on the same day.';
    case 'future':
      return `That ends after now (${formatTime(now)}). Sessions can't be in the future.`;
    case 'overlap': {
      const s = check.clash;
      const what = s.phase === 'focus' ? sessionLabel(s, byId) : `a ${PHASE_LABEL[s.phase].toLowerCase()}`;
      return `That overlaps ${what}, ${formatTime(s.startedAt)}–${formatTime(s.endedAt)}. Change the time or the length.`;
    }
    case 'live':
      return `That overlaps the ${PHASE_LABEL[check.phase].toLowerCase()} on the timer now. Change the time or the length.`;
  }
}

function SessionForm(props: {
  editing: Editing;
  subjects: Subject[];
  byId: Map<string, Subject>;
  suggestions: (subjectId: string) => string[];
  defaultTarget: StudyTarget | undefined;
  defaultMinutes: number;
  now: number;
  sessions: StoredSession[];
  live: Live | undefined;
  onClose: () => void;
  onSave: (old: StoredSession | undefined, next: StoredSession) => Promise<void>;
  onDelete: (session: StoredSession) => Promise<void>;
}) {
  const { editing, now, byId } = props;
  const session = editing.kind === 'edit' ? editing.session : undefined;
  const isBreak = session !== undefined && session.phase !== 'focus';
  // Recorded sessions keep the times the timer measured; added ones can move.
  const movable = !session || session.added === true;
  const day = session ? session.startedAt : editing.kind === 'add' ? editing.day : now;

  // Active subjects to choose from, plus an archived one the session already names.
  const current = session?.subjectId ? byId.get(session.subjectId) : undefined;
  const options = activeSubjects(props.subjects);
  if (current?.archived) options.push(current);

  // A new session starts on what is being studied, or the first subject.
  const studying = options.some((s) => s.id === props.defaultTarget?.subjectId) ? props.defaultTarget : undefined;
  const firstSubject = session ? (session.subjectId ?? '') : (studying?.subjectId ?? options[0]?.id ?? '');
  const firstTopic = session ? (session.topic ?? '') : (studying?.topic ?? '');
  const [subjectId, setSubjectId] = useState(firstSubject);
  const [topic, setTopic] = useState(firstTopic);
  const [start, setStart] = useState(() =>
    session ? timeValue(session.startedAt) : freeStart({ day, minutes: props.defaultMinutes, now, sessions: props.sessions, live: props.live }),
  );
  const [minutes, setMinutes] = useState(String(session ? Math.round(session.actualMs / MINUTE) : props.defaultMinutes));
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const ids = useId();

  // The topic it came with belongs to its subject: it goes with it and comes back with it. A typed one stays.
  const pickSubject = (id: string) => {
    setSubjectId(id);
    setTopic((t) => (id === firstSubject ? t || firstTopic : t === firstTopic ? '' : t));
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      props.onClose();
    } catch {
      setError("Couldn't save this in your browser. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const target: StudyTarget | undefined = subjectId ? { subjectId, topic } : undefined;
    if (session && !movable) return run(() => props.onSave(session, retarget(session, target)));
    const check = addedSession({
      day,
      start,
      minutes: Number(minutes),
      target,
      now,
      sessions: props.sessions,
      replacing: session?.id,
      live: props.live,
    });
    if (!check.ok) return setError(problemText(check, now, byId));
    return run(() => props.onSave(session, check.session));
  };

  const when = session
    ? `${dayName(session.startedAt, now)} · ${formatTime(session.startedAt)}–${formatTime(session.endedAt)} · ${formatDuration(session.actualMs)}`
    : dayName(day, now);

  return (
    <form
      className="session-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!isBreak && !busy) void save();
      }}
    >
      <p className="dialog-sub num">{when}</p>

      {isBreak ? (
        <p className="dialog-note">Breaks have no subject. You can delete this one.</p>
      ) : (
        <>
          <div className="field">
            <label htmlFor={`${ids}-subject`}>Subject</label>
            <select id={`${ids}-subject`} className="field-control" value={subjectId} onChange={(e) => pickSubject(e.target.value)}>
              <option value="">No subject</option>
              {options.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.archived ? ' (archived)' : ''}
                </option>
              ))}
            </select>
          </div>
          {subjectId && (
            <div className="field">
              <label htmlFor={`${ids}-topic`}>Topic (optional)</label>
              <input
                id={`${ids}-topic`}
                className="field-control"
                maxLength={MAX_TOPIC}
                list={`${ids}-topics`}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
              <datalist id={`${ids}-topics`}>
                {props.suggestions(subjectId).map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
          )}
          {movable && (
            <div className="fields">
              <div className="field">
                <label htmlFor={`${ids}-start`}>Started at</label>
                <input
                  id={`${ids}-start`}
                  className="field-control num"
                  type="time"
                  value={start}
                  onChange={(e) => {
                    setStart(e.target.value);
                    setError(undefined);
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor={`${ids}-minutes`}>Minutes</label>
                <input
                  id={`${ids}-minutes`}
                  className="field-control num"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_ADDED_MINUTES}
                  value={minutes}
                  onChange={(e) => {
                    setMinutes(e.target.value);
                    setError(undefined);
                  }}
                />
              </div>
            </div>
          )}
          {!session && <p className="dialog-note">Counts as a finished epoch, marked Added.</p>}
        </>
      )}

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      {session && confirming && (
        <div className="session-confirm">
          <p>
            {isBreak
              ? "Delete this break? It leaves your timeline. This can't be undone."
              : `Delete this ${formatDuration(session.actualMs)} session? It leaves your timeline, stats, plans and Wrapped. This can't be undone.`}
          </p>
          <div className="controls">
            <button type="button" className="btn btn-danger btn-small" autoFocus disabled={busy} onClick={() => void run(() => props.onDelete(session))}>
              {isBreak ? 'Delete break' : 'Delete session'}
            </button>
            <button type="button" className="btn btn-text btn-small" onClick={() => setConfirming(false)}>
              Keep it
            </button>
          </div>
        </div>
      )}

      {/* One question at a time: while deleting is asked about, its own buttons are the only ones. */}
      {!confirming && (
        <footer className="dialog-footer">
          {session ? (
            <button type="button" className="btn btn-text session-delete" onClick={() => setConfirming(true)}>
              Delete
            </button>
          ) : (
            <span />
          )}
          <div className="controls">
            <button type="button" className="btn btn-text" onClick={props.onClose}>
              {isBreak ? 'Close' : 'Cancel'}
            </button>
            {!isBreak && (
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {session ? 'Save' : 'Add session'}
              </button>
            )}
          </div>
        </footer>
      )}
    </form>
  );
}
