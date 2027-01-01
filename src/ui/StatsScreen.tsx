// Stats: how much, on what, and when. One panel answers the first two: the
// period's totals over its days, split by subject, beside the list of those
// subjects. Picking a subject there narrows every figure on the screen to it.

import { useMemo, useState, type ReactNode } from 'react';
import type { BrowserApp } from '../app/browser';
import type { TimerSnapshot } from '../app/timerStore';
import { latest, useStored, type Stored } from '../app/useStored';
import { addDays, liveFocus, startOfDay } from '../stats/day';
import type { RangeStats } from '../stats/range';
import { statsView } from '../stats/view';
import { DayColumns } from './DayColumns';
import { CountUp } from './Digits';
import { formatDuration, plural } from './format';
import { HoursPanel } from './Heatmap';
import { Segmented } from './Segmented';
import { firstRows, PlanRealityPanel, SubjectList, TOP_SUBJECTS } from './SubjectPanels';
import { subjectName, subjectStyle } from './subjectStyle';
import { WrapTeaser } from './WrappedRoute';

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];
const RANGE_KEY = 'epoch.statsRange';

const weekdayLong = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fullDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

function readRange(): Range {
  try {
    const saved = Number(localStorage.getItem(RANGE_KEY));
    return RANGES.find((r) => r === saved) ?? 30;
  } catch {
    return 30;
  }
}

export function StatsScreen({ app, snapshot }: { app: BrowserApp; snapshot: TimerSnapshot }) {
  const [range, setRange] = useState<Range>(readRange);
  const [picked, setPicked] = useState<string>();
  const [allSubjects, setAllSubjects] = useState(false);
  const stored = useStored(app);
  const data = latest(stored);
  const { state, now } = snapshot;
  const subjects = useMemo(() => new Map((data?.subjects ?? []).map((s) => [s.id, s])), [data]);

  const choose = (r: Range) => {
    setRange(r);
    try {
      localStorage.setItem(RANGE_KEY, String(r));
    } catch {
      // A remembered range is a convenience only.
    }
  };

  // Every figure is in whole minutes, so once a minute is often enough while the timer ticks.
  const minute = Math.floor(now / 60_000);
  const view = useMemo(() => data && statsView(data, liveFocus(state, now), now, range, picked), [data, state, minute, range, picked]);
  const empty = view?.whole.focusedMs === 0;
  const name = view?.only === undefined ? undefined : subjectName(subjects, view.only || undefined);
  const hasSubjects = view?.rows.some((r) => r.subjectId);
  // The list names the chart's colours: a subject it leaves out is grey there. A picked one is always in it.
  const pickedLate = view?.only !== undefined && view.rows.findIndex((r) => (r.subjectId ?? '') === view.only) >= TOP_SUBJECTS;
  const listed = view ? firstRows(view.rows, TOP_SUBJECTS, allSubjects || pickedLate) : [];

  return (
    <>
      <header className="title-row title-row-split">
        <div>
          <h1>Stats</h1>
          <p className="subline" aria-live="polite">
            {!view ? '\u00a0' : empty ? (data!.sessions.length ? `No focus in the last ${range} days` : 'Nothing recorded yet') : finding(view.stats, view.focusedMs, range, now, name)}
          </p>
        </div>
        {!(empty && !data?.sessions.length) && (
          <Segmented label="Period" options={RANGES.map((r) => ({ value: r, label: `${r} days` }))} value={range} onChange={choose} />
        )}
      </header>

      {stored.status === 'error' && (
        <p className="notice notice-error notice-top" role="status">
          Your history couldn't be read from this browser.{' '}
          <button type="button" className="btn-inline" onClick={stored.reload}>
            Try again
          </button>
        </p>
      )}

      {stored.status === 'loading' && <Loading />}
      {data && <WrapTeaser data={data} now={now} />}
      {data && empty && <Nothing data={data} now={now} range={range} onRange={choose} />}
      {view && !empty && (
        // A new key with each period, so the charts draw in again.
        <div key={range} className="grid draws-in">
          <section className="panel stats-main" aria-label={`Focus in the last ${range} days`}>
            <dl className="figures figures-kpi">
              <Kpi label="Focused" note={<FocusedNote stats={view.stats} firstDay={view.firstDay} range={range} narrowed={name !== undefined} />}>
                <CountUp value={view.focusedMs} format={formatDuration} />
              </Kpi>
              <Kpi label="Daily average" note={averageNote(view.stats)}>
                <CountUp value={view.stats.dailyAverageMs} format={formatDuration} />
              </Kpi>
              <Kpi label="Completed" note={completedNote(view.stats)}>
                <CountUp value={view.stats.completed} />
                <span className="unit"> {view.stats.completed === 1 ? 'epoch' : 'epochs'}</span>
              </Kpi>
              <Kpi label="Current streak" note={streakNote(view.stats, view.todayCounted)}>
                <CountUp value={view.stats.currentStreak} />
                <span className="unit"> {view.stats.currentStreak === 1 ? 'day' : 'days'}</span>
              </Kpi>
            </dl>
            <div className={hasSubjects ? 'stats-split' : 'stats-split is-whole'}>
              <section className="chart-panel" aria-labelledby="daily-title">
                <header className="panel-head">
                  <h2 id="daily-title" className="panel-title">
                    Focus per day
                  </h2>
                  <span className="panel-meta chart-key num">
                    {(name !== undefined || listed.length < view.rows.length) && (
                      <span>
                        <i className="swatch swatch-rest" aria-hidden="true" />
                        Other subjects
                      </span>
                    )}
                    <span>
                      <i className="swatch swatch-reference" aria-hidden="true" />
                      Average {formatDuration(view.stats.dailyAverageMs)}
                    </span>
                  </span>
                </header>
                <DayColumns
                  totals={view.days}
                  average={view.stats.dailyAverageMs}
                  label={`Focus time per day in the last ${range} days`}
                  split={{ parts: view.parts, subjects, on: true, only: view.only, named: new Set(listed.map((r) => r.subjectId ?? '')) }}
                  markBest={view.only === undefined && view.whole.activeDays > 1}
                />
                {!hasSubjects && <p className="split-hint">Choose a subject before you start a session, and these columns split by subject.</p>}
              </section>
              {hasSubjects && (
                <SubjectList
                  rows={listed}
                  count={view.rows.length}
                  minutes={view.minutes}
                  shares={view.shares}
                  subjects={subjects}
                  only={view.only}
                  onPick={setPicked}
                  onOpen={pickedLate || firstRows(view.rows, TOP_SUBJECTS, false).length === view.rows.length ? undefined : () => setAllSubjects((all) => !all)}
                />
              )}
            </div>
          </section>
          <HoursPanel stats={view.stats} whole={view.whole} style={subjectStyle(subjects.get(view.only ?? ''))} wide={!data!.plans.length} />
          {data!.plans.length > 0 && <PlanRealityPanel reality={view.reality} subjects={subjects} only={view.only} range={range} />}
        </div>
      )}
    </>
  );
}

/** The one line under the title: the period's total, and the day it leans on. */
export function finding(stats: RangeStats, focusedMs: number, range: number, now: number, subject?: string): string {
  const total = `${formatDuration(focusedMs)} ${subject ? `of ${subject}` : 'focused'} in the last ${range} days`;
  const best = stats.bestDay;
  if (!best) return total;
  const on = best.day === startOfDay(now) ? 'today' : `on ${weekdayLong.format(best.day)}`;
  if (stats.activeDays === 1) return `${total}, all of it ${on}`;
  if (range <= 7) return `${total}, most ${on}`;
  const strongest = stats.weekdays.reduce((a, b) => (b.averageMs > a.averageMs ? b : a));
  return `${total}, strongest on ${weekdayLong.format(new Date(2026, 0, 4 + strongest.weekday))}s`; // 4 Jan 2026 is a Sunday
}

function averageNote({ activeDays, countedDays, averageSessionMs }: RangeStats): string {
  const days = countedDays === 1 ? 'one day so far' : `on ${activeDays} of ${countedDays} days`;
  return averageSessionMs ? `${days}, ${formatDuration(averageSessionMs)} a session` : days;
}

function completedNote({ completed, stoppedEarly }: RangeStats): string {
  if (!completed && !stoppedEarly) return 'none finished yet';
  if (!stoppedEarly) return 'every one you started';
  return `${Math.round((completed / (completed + stoppedEarly)) * 100)}% finished, ${stoppedEarly} stopped early`;
}

export function streakNote({ currentStreak, longestStreak }: Pick<RangeStats, 'currentStreak' | 'longestStreak'>, todayCounted: boolean): string {
  if (!currentStreak) return longestStreak ? `longest was ${plural(longestStreak, 'day')}` : 'finish a session to start one';
  if (!todayCounted) return 'finish a session today to keep it';
  if (longestStreak < 2) return 'today counted';
  return currentStreak >= longestStreak ? 'today counted, your longest yet' : `today counted, longest ${longestStreak}`;
}

function Kpi(props: { label: string; note: ReactNode; children: ReactNode }) {
  return (
    <div>
      <dt>{props.label}</dt>
      <dd className="num">{props.children}</dd>
      <dd className="kpi-note num">{props.note}</dd>
    </div>
  );
}

/** A change against the period before: more focus is good, so up is green and down is red. */
function FocusedNote(props: { stats: RangeStats; firstDay?: number; range: number; narrowed: boolean }) {
  const { stats, firstDay, range } = props;
  // History that starts inside the period has nothing before it to compare with.
  if (!stats.previous) {
    if (firstDay === undefined) return 'on the timer now';
    return props.narrowed ? `first studied on ${shortDate.format(firstDay)}` : `since ${shortDate.format(firstDay)}, your first day`;
  }
  const diff = stats.focusedMs - stats.previous.focusedMs;
  const change = formatDuration(Math.abs(diff));
  // Compare what is displayed, so "+0 m" can't appear in colour.
  if (change === formatDuration(0)) return `same as the ${range} days before`;
  return (
    <>
      <span className={diff > 0 ? 'positive' : 'negative'}>
        {diff > 0 ? '+' : '−'}
        {change}
      </span>{' '}
      on the {range} days before
    </>
  );
}

/** The main panel's shape while the history is read, so nothing below it moves when it arrives. */
function Loading() {
  return (
    <div className="grid" aria-busy="true">
      <section className="panel stats-main is-loading">
        <dl className="figures figures-kpi">
          {['Focused', 'Daily average', 'Completed', 'Current streak'].map((label) => (
            <Kpi key={label} label={label} note={'\u00a0'}>
              <span className="skeleton" />
            </Kpi>
          ))}
        </dl>
      </section>
    </div>
  );
}

/** Nothing to draw: never studied here, or not in this period. Either way, what to do next. */
function Nothing(props: { data: Stored; now: number; range: Range; onRange: (r: Range) => void }) {
  const { data, now, range } = props;
  const last = data.sessions.findLast((s) => s.phase === 'focus');
  const wider = last && RANGES.find((r) => r > range && last.startedAt >= addDays(startOfDay(now), -(r - 1)));
  return (
    <section className="panel stats-nothing">
      <h2>{last ? `Your last session was on ${fullDate.format(last.startedAt)}` : 'Your stats start with your first session'}</h2>
      <p>
        {last
          ? `That was before these ${range} days.`
          : 'They show how long you focus each day, on which subjects, and at what hours. Everything stays in this browser.'}
      </p>
      <div className="controls">
        {wider && (
          <button type="button" className="btn btn-primary" onClick={() => props.onRange(wider)}>
            Show {wider} days
          </button>
        )}
        <a className={wider ? 'btn btn-secondary' : 'btn btn-primary'} href="#/">
          Start a session
        </a>
      </div>
    </section>
  );
}
