import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { elapsedMs, remainingMs } from '../engine/countdown';
import { epochsSpanMs, upcoming, type PlannedPhase } from '../engine/schedule';
import type { BrowserApp } from '../app/browser';
import { useDaySessions, type DayHistory, type Loadable } from '../app/useDaySessions';
import { useStudy } from '../app/useStudy';
import type { TimerSnapshot } from '../app/timerStore';
import { dailyTotals, startOfDay, streakDays, summarizeDay } from '../stats/day';
import { dayKey, isItemDone, itemFor, nextOpenItem, planProgress, topicSuggestions } from '../study/plans';
import type { Subject } from '../study/subjects';
import { DayStrip, type LiveBlock } from './DayStrip';
import { PHASE_LABEL, formatCountdown, formatDay, formatDuration, formatTime, plural } from './format';
import { DayColumns } from './DayColumns';
import { Digits, Rolling } from './Digits';
import { isFocusRunning } from './FocusOverlay';
import { PlanEditor } from './PlanEditor';
import { PlanPanel } from './PlanPanel';
import { studyLabel, subjectStyle } from './subjectStyle';
import { useChange } from './useChange';
import { useFlip } from './useFlip';
import { useLabelMorph } from './useLabelMorph';
import { usePresence } from './usePresence';

const LIST_LIMIT = 5;
/** How long the bar keeps its quick drain after a phase change (a little over the 520 ms transition). */
const HANDOFF_MS = 700;
/** The glint and the held-back drain after a finished focus session (see .fill.is-finishing). */
const FINISH_MS = 1400;
/** The suggestion button's fade out once taken (see .studying-next.is-leaving). */
const SUGGESTION_EXIT_MS = 160;
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export function TimerScreen({ app, snapshot }: { app: BrowserApp; snapshot: TimerSnapshot }) {
  const { store } = app;
  const { state, settings, now } = snapshot;
  const c = state.countdown;
  const phases = upcoming(state, settings, now, 4);
  const next = phases[1]!;
  const left = remainingMs(c, now);
  const progress = c.status === 'idle' ? 0 : elapsedMs(c, now) / c.durationMs;
  const isFocus = state.phase === 'focus';
  // A new phase: the heading rises in, and the bar drains back quickly while it changes colour.
  const phaseChange = useChange(state.phase, now);
  const handingOff = now - phaseChange.at < HANDOFF_MS;
  // A focus session ran to its end (skipping one doesn't count it): a light passes over the full bar first.
  const cycleChange = useChange(state.completedInCycle, now);
  const finishing = cycleChange.value > (cycleChange.previous ?? Infinity) && now - cycleChange.at < FINISH_MS;

  const history = useDaySessions(app, now);
  const day = dayKey(now);
  const study = useStudy(app, day);
  const [editing, setEditing] = useState(false);

  const historyData = history.status === 'ready' ? history.data : history.status === 'error' ? history.lastGood : undefined;
  const studyData = study.status === 'ready' ? study.data : study.status === 'error' ? study.lastGood : undefined;
  const subjects = useMemo(() => studyData?.subjects ?? [], [studyData]);
  const byId = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const today = historyData?.today ?? [];
  const planned = planProgress(studyData?.plan, today);
  const leftEpochs = Math.max(0, planned.planned - planned.achieved);
  const remaining = leftEpochs
    ? `${plural(leftEpochs, 'epoch')} left · about ${formatDuration(epochsSpanMs(leftEpochs, state.completedInCycle, settings))}`
    : 'Plan done for today.';
  const suggestions = (subjectId: string) => topicSuggestions(subjectId, historyData?.recent ?? [], studyData?.recentPlans ?? []);
  const previous = studyData?.recentPlans.at(-1);
  const yesterday = dayKey(new Date(new Date(now).setDate(new Date(now).getDate() - 1)).getTime());
  const previousLabel = previous
    ? previous.day === yesterday
      ? 'Same as yesterday'
      : `Same as ${shortDay.format(new Date(`${previous.day}T12:00:00`))}`
    : '';

  const primary =
    c.status === 'running'
      ? { label: 'Pause', run: store.pause }
      : c.status === 'paused'
        ? { label: 'Resume', run: store.resume }
        : { label: isFocus ? 'Start focus' : 'Start break', run: store.start };

  // The buttons ease to the width of new words instead of jumping.
  const skipLabel = `Skip to ${PHASE_LABEL[next.phase].toLowerCase()}`;
  const primaryButton = useRef<HTMLButtonElement>(null);
  const skipButton = useRef<HTMLButtonElement>(null);
  useLabelMorph(primaryButton, primary.label);
  useLabelMorph(skipButton, skipLabel);

  // Space starts, pauses and resumes, unless a control has focus (it handles Space itself).
  // While focus runs, the full-screen view owns the key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isFocusRunning(state) || editing) return;
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t.closest('button, a, input, select, textarea, [contenteditable], dialog')) return;
      e.preventDefault();
      primary.run();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const position = isFocus
    ? `Session ${state.completedInCycle + 1} of ${settings.longBreakEvery}`
    : state.phase === 'longBreak'
      ? `Cycle of ${plural(settings.longBreakEvery, 'session')} done`
      : `${plural(state.completedInCycle, 'session')} done this cycle`;
  const status =
    c.status === 'running'
      ? `ends at ${formatTime(c.endsAt)}`
      : c.status === 'paused'
        ? 'paused'
        : `${PHASE_LABEL[next.phase].toLowerCase()} next`;
  const target = state.target ? byId.get(state.target.subjectId) : undefined;
  // Suggest the next plan row when nothing is chosen, or when the chosen row is done.
  // Only a suggestion: the person picks it, or anything else.
  const currentItem = itemFor(studyData?.plan, state.target);
  const currentDone = currentItem ? isItemDone(currentItem, planned) : false;
  const nextItem = nextOpenItem(studyData?.plan, planned, currentItem);
  const suggested = !state.target || currentDone ? nextItem : undefined;
  const suggestedSubject = suggested ? byId.get(suggested.subjectId) : undefined;
  // The suggestion fades in when it appears, and stays a moment to fade out once taken.
  const suggestionId = suggested && suggestedSubject ? suggested.id : undefined;
  const [lastSuggestionId, setLastSuggestionId] = useState(suggestionId);
  if (suggestionId !== undefined && suggestionId !== lastSuggestionId) setLastSuggestionId(suggestionId);
  const suggestion = usePresence(suggestionId !== undefined, SUGGESTION_EXIT_MS);
  const suggestionChange = useChange(suggestionId, now);
  const shownItem = suggestion.mounted ? studyData?.plan?.items.find((i) => i.id === (suggestionId ?? lastSuggestionId)) : undefined;
  const shownSubject = shownItem ? byId.get(shownItem.subjectId) : undefined;
  // A new subject or topic: its name rises in while the dot fades to its colour.
  const targetChange = useChange(studyLabel(target, state.target?.topic, ''), now);

  return (
    <>
      <header className="title-row">
        <h1 key={phaseChange.count} className={phaseChange.count ? 'enters' : undefined}>
          {PHASE_LABEL[state.phase]}
        </h1>
        <p key={`sub-${phaseChange.count}`} className={phaseChange.count ? 'subline enters' : 'subline'}>
          {position} · {status}
        </p>
      </header>

      <div className="grid">
        <section className="panel countdown" aria-label="Countdown">
          <div className={`studying${target ? '' : ' is-empty'}`} style={subjectStyle(target)}>
            <i className="dot dot-subject" aria-hidden="true" />
            {isFocus ? 'Studying ' : 'After the break: '}
            <span key={targetChange.count} className={targetChange.count ? 'studying-what enters' : 'studying-what'}>
              {studyLabel(target, state.target?.topic, 'no subject chosen')}
            </span>
            {currentDone && <span className="studying-note">· done for today</span>}
            {shownItem && shownSubject && (
              <button
                type="button"
                className={`btn btn-secondary btn-small studying-next${suggestion.leaving ? ' is-leaving' : suggestionChange.count ? ' enters' : ''}`}
                style={subjectStyle(shownSubject)}
                onClick={() => store.setTarget({ subjectId: shownItem.subjectId, topic: shownItem.topic })}
                tabIndex={suggestion.leaving ? -1 : undefined}
              >
                <i className="dot dot-subject" aria-hidden="true" />
                <span>
                  {state.target ? 'Switch to ' : 'Study '}
                  {studyLabel(shownSubject, shownItem.topic)}
                </span>
              </button>
            )}
          </div>

          <p
            className={`digits${c.status === 'paused' ? ' is-paused' : c.status === 'running' ? ' is-running' : ''}`}
            role="timer"
            aria-live="off"
            aria-label={formatCountdown(left)}
          >
            <Digits value={formatCountdown(left)} />
          </p>

          <div className="progress">
            <div
              className="track"
              role="progressbar"
              aria-label={`${PHASE_LABEL[state.phase]} progress`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <div
                className={`fill ${isFocus ? 'fill-focus' : 'fill-break'}${handingOff ? ' is-handing-off' : ''}${finishing ? ' is-finishing' : ''}`}
                style={{ clipPath: `inset(0 ${100 - progress * 100}% 0 0 round 999px)` }}
              />
            </div>
            <div className="ends num">
              <span>{c.status === 'idle' ? 'Not started' : `Started ${formatTime(c.startedAt)}`}</span>
              <span>{c.status === 'idle' ? formatDuration(c.durationMs) : `Ends ${formatTime(phases[0]!.endsAt)}`}</span>
            </div>
          </div>

          <div className="controls">
            <button ref={primaryButton} type="button" className="btn btn-primary" onClick={primary.run} aria-keyshortcuts="Space">
              <span className="btn-label">{primary.label}</span>
            </button>
            <button ref={skipButton} type="button" className="btn btn-secondary" onClick={store.skip}>
              <span className="btn-label">{skipLabel}</span>
            </button>
            {c.status !== 'idle' && (
              <button type="button" className="btn btn-text" onClick={store.reset}>
                Reset
              </button>
            )}
            <span className="hint">Space to {primary.label.toLowerCase().replace(/ (focus|break)$/, '')}</span>
          </div>
        </section>

        <PlanPanel
          app={app}
          plan={studyData?.plan}
          progress={planned}
          subjects={subjects}
          target={state.target}
          // Until today's sessions are in too, so the rows never show a false 0 done (or animate to the real count).
          loading={study.status === 'loading' || history.status === 'loading'}
          onEdit={() => setEditing(true)}
          suggestions={suggestions}
          remaining={remaining}
          next={nextItem}
          previous={previous}
          previousLabel={previousLabel}
          day={day}
        />

        <HistoryPanels snapshot={snapshot} history={history} byId={byId} phases={phases} shift={phaseChange.count} />
      </div>

      <PlanEditor
        open={editing}
        onClose={() => setEditing(false)}
        app={app}
        day={day}
        dayLabel="today"
        isToday
        plan={studyData?.plan}
        previous={previous}
        previousLabel={previousLabel}
        subjects={subjects}
        suggestions={suggestions}
        settings={settings}
        completedInCycle={state.completedInCycle}
        now={now}
        sessions={today}
      />
    </>
  );
}

function HistoryPanels(props: {
  snapshot: TimerSnapshot;
  history: Loadable<DayHistory>;
  byId: Map<string, Subject>;
  phases: PlannedPhase[];
  /** Phase changes so far: the Up next rows are keyed by position from it, so they slide up when a phase ends. */
  shift: number;
}) {
  const { snapshot, history, byId, phases, shift } = props;
  const upNext = useRef<HTMLOListElement>(null);
  useFlip(upNext);
  // A session just finished or stopped opens in at the top; the rest slide down.
  const sessionList = useRef<HTMLUListElement>(null);
  useFlip(sessionList);
  const { state, settings, now } = snapshot;
  const c = state.countdown;
  const dayStart = startOfDay(now);

  const live: LiveBlock | undefined =
    c.status === 'idle' || c.startedAt < dayStart
      ? undefined
      : {
          startedAt: c.startedAt,
          elapsedEnd: c.status === 'running' ? Math.min(now, c.endsAt) : now,
          endsAt: c.status === 'running' ? c.endsAt : now + c.remainingMs,
          isFocus: state.phase === 'focus',
          subjectId: state.target?.subjectId,
        };
  const liveFocusMs = state.phase === 'focus' && c.status !== 'idle' ? elapsedMs(c, now) : 0;

  const data = history.status === 'ready' ? history.data : history.status === 'error' ? history.lastGood : undefined;
  const today = data?.today ?? [];
  // One variable for today's focus time: the figure, today's column and the week total all read it.
  const summary = summarizeDay(today, liveFocusMs);
  const streak = data ? streakDays(data.recent, now) : 0;
  const week = dailyTotals(data?.recent ?? [], now, 7, summary.focusedMs);
  const weekTotal = week.reduce((sum, d) => sum + d.focusedMs, 0);
  const latest = [...today].reverse().slice(0, LIST_LIMIT);
  const figure = (value: ReactNode) => (data ? value : <span className="skeleton" />);

  return (
    <>
      <section className="panel today" aria-labelledby="today-title">
        <header className="panel-head">
          <h2 id="today-title" className="panel-title">
            Today
          </h2>
          <span className="panel-meta">{formatDay(now)}</span>
        </header>

        <dl className="figures">
          <div>
            <dt>Focused</dt>
            <dd className="num">{figure(formatDuration(summary.focusedMs))}</dd>
          </div>
          <div>
            <dt>Completed</dt>
            <dd className="num">
              {figure(
                <>
                  <Rolling value={summary.completed} />
                  <span className="unit"> {summary.completed === 1 ? 'epoch' : 'epochs'}</span>
                </>,
              )}
            </dd>
          </div>
          <div>
            <dt>Stopped early</dt>
            <dd className="num">{figure(summary.stoppedEarly)}</dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd className="num">
              {figure(
                <>
                  {streak}
                  <span className="unit"> {streak === 1 ? 'day' : 'days'}</span>
                </>,
              )}
            </dd>
          </div>
        </dl>

        <DayStrip sessions={today} live={live} now={now} dayStart={dayStart} subjects={byId} />

        {history.status === 'error' && (
          <p className="notice" role="status">
            Couldn't read your history from this browser. The timer still works and keeps saving.
          </p>
        )}
      </section>

      <section className="panel upnext" aria-labelledby="upnext-title">
        <h2 id="upnext-title" className="panel-title">
          Up next
        </h2>
        <ol ref={upNext} className="rows">
          {phases.map((p, i) => (
            <li key={shift + i} data-flip={shift + i} className={`row-card${i === 0 ? ' is-current' : ''}`}>
              <i className={`dot ${p.phase === 'focus' ? 'dot-focus' : 'dot-break'}`} aria-hidden="true" />
              <span className="row-main">
                <span className="row-label">
                  {PHASE_LABEL[p.phase]}
                  {p.focusNumber !== undefined && <span className="row-meta"> {p.focusNumber} of {settings.longBreakEvery}</span>}
                </span>
                <span className="row-sub">{i === 0 ? (c.status === 'idle' ? 'Ready' : 'Now') : formatDuration(p.durationMs)}</span>
              </span>
              <span className="row-time num">
                {formatTime(p.startsAt)}–{formatTime(p.endsAt)}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel sessions" aria-labelledby="sessions-title">
        <header className="panel-head">
          <h2 id="sessions-title" className="panel-title">
            Sessions today
          </h2>
          {today.length > LIST_LIMIT && (
            <a className="link" href="#/stats">
              {`View all ${today.length}`}
            </a>
          )}
        </header>
        {history.status === 'loading' ? (
          <ul className="session-list" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="session">
                <span className="skeleton wide" />
              </li>
            ))}
          </ul>
        ) : latest.length === 0 ? (
          <p className="empty">No sessions yet today. Each one you finish or stop appears here and on the timeline.</p>
        ) : (
          <ul ref={sessionList} className="session-list">
            {latest.map((s) => {
              const subject = s.subjectId ? byId.get(s.subjectId) : undefined;
              return (
                <li key={`${s.startedAt}-${s.phase}`} data-flip={`${s.startedAt}-${s.phase}`} className="session" style={subjectStyle(subject)}>
                  <span className="session-phase">
                    <i className={`dot ${s.phase !== 'focus' ? 'dot-break' : subject ? 'dot-subject' : 'dot-focus'}`} aria-hidden="true" />
                    <span className="session-what">{s.phase === 'focus' ? studyLabel(subject, s.topic, 'Focus') : PHASE_LABEL[s.phase]}</span>
                  </span>
                  <span className="session-time num">
                    {formatTime(s.startedAt)}–{formatTime(s.endedAt)}
                  </span>
                  <span className="session-length num">
                    {formatDuration(s.actualMs)}
                    {!s.completed && <span className="session-note">stopped early</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel week-panel" aria-labelledby="week-title">
        <header className="panel-head">
          <h2 id="week-title" className="panel-title">
            Last 7 days
          </h2>
          <span className="panel-meta num">{data ? `${formatDuration(weekTotal)}` : ''}</span>
        </header>
        <DayColumns totals={week} label="Focus time on each of the last seven days" />
      </section>
    </>
  );
}
