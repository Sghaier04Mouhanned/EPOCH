// What each card of Wrapped says, and the drawing that shows it. Every number
// comes from stats/wrap.ts and stats/year.ts; here they are only put in words.

import type { CSSProperties, ReactNode } from 'react';
import { mondayFirst } from '../stats/range';
import { WRAP_OPENS_DAY, type WrapData } from '../stats/wrap';
import { hoursOf, spread, type YearShape } from '../stats/year';
import type { Subject } from '../study/subjects';
import { formatDuration, formatTime, plural } from './format';
import { subjectName } from './subjectStyle';
import { Columns, Squares, WeekDots, YearRing, type ColumnLabel } from './WrappedArt';

const date = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, options);
const MONTHS = Array.from({ length: 12 }, (_, m) => date({ month: 'long' }).format(new Date(2026, m, 1)));
const MONTHS_SHORT = Array.from({ length: 12 }, (_, m) => date({ month: 'short' }).format(new Date(2026, m, 1)));
/** Monday first: 5 Jan 2026 is one. */
const DAYS = Array.from({ length: 7 }, (_, d) => date({ weekday: 'long' }).format(new Date(2026, 0, 5 + d)));
const DAYS_SHORT = Array.from({ length: 7 }, (_, d) => date({ weekday: 'short' }).format(new Date(2026, 0, 5 + d)));
const hourFormat = date({ hour: 'numeric' });
const hourLabel = (h: number) => hourFormat.format(new Date(2026, 0, 5, h)).replace(/\s/g, '\u00a0');
const longDay = date({ weekday: 'long', month: 'long', day: 'numeric' });
const monthDay = date({ month: 'long', day: 'numeric' });
const shortDay = date({ month: 'short', day: 'numeric' });
/** The day Wrapped opens, every year. */
export const wrapOpens = monthDay.format(new Date(2026, 11, WRAP_OPENS_DAY));
const pct = (x: number) => `${Math.round(x * 100)}%`;

export interface Card {
  key: string;
  /** The whole screen's colour: a subject's (0-15), the accent or ink. */
  field: number | 'accent' | 'ink';
  /** How text and drawing share the screen. */
  layout: 'centre' | 'side' | 'stack' | 'full';
  body: ReactNode;
}

/**
 * The large words on a card, led in by `say` in the same sentence. They are
 * sized to their longest word, so a long name fits its column on any screen.
 */
function Title({ say, children, size = 'big' }: { say?: string; children: string; size?: 'big' | 'huge' }) {
  // A percent sign is as wide as two letters.
  const longest = Math.max(...children.replace('%', '%%').split(/[ -]/).map((word) => word.length));
  const long = children.length > 44 ? ' is-longest' : children.length > 22 ? ' is-long' : '';
  return (
    <h2>
      {say && <span className="wrap-say">{say} </span>}
      <span className={`wrap-${size}${long}`} style={{ '--longest': Math.max(3, longest) } as CSSProperties}>
        {children}
      </span>
    </h2>
  );
}

const Text = ({ children }: { children: ReactNode }) => <div className="wrap-text">{children}</div>;
const Art = ({ children, caption }: { children: ReactNode; caption?: string }) => (
  <figure className="wrap-art">
    {children}
    {caption && <figcaption>{caption}</figcaption>}
  </figure>
);

const PERSONALITY: Record<WrapData['personality'], string> = {
  steady: 'The Steady One',
  marathoner: 'The Marathoner',
  earlyBird: 'The Early Bird',
  nightOwl: 'The Night Owl',
  weekendWarrior: 'The Weekend Warrior',
  explorer: 'The Explorer',
  focused: 'The Focused One',
};

/** Why the year got its personality, in words and as the drawing that settles it. */
function evidence(w: WrapData, year: YearShape, subjects: Map<string, Subject>): { line: string; art: ReactNode; caption: string } {
  const byHour = Array.from({ length: 24 }, (_, h) => year.week.reduce((sum, row) => sum + row[h]!, 0));
  const hourTicks = [0, 6, 12, 18].map((at) => ({ at, text: hourLabel(at) }));
  switch (w.personality) {
    case 'steady': {
      // Whole weeks, Monday at the top.
      const before = mondayFirst(new Date(year.days[0]!.day).getDay());
      const groups: { count: number; white?: boolean; quiet?: boolean }[] = before ? [{ count: before, quiet: true }] : [];
      for (const d of year.days) {
        const white = d.focusedMs > 0;
        const last = groups.at(-1);
        if (last && !!last.white === white) last.count += 1;
        else groups.push(white ? { count: 1, white } : { count: 1, quiet: true });
      }
      return { line: `You studied on ${w.activeDays} of ${w.daysElapsed} days.`, art: <Squares groups={groups} byColumn={7} />, caption: 'Each column is a week, Monday at the top. Lit squares are days you studied.' };
    }
    case 'marathoner': {
      const studied = year.days.filter((d) => d.focusedMs > 0).map((d) => d.focusedMs);
      const { values, weekly } = spread(studied);
      return {
        line: `When you studied, you stayed: ${formatDuration(w.habits.averagePerActiveDayMs)} on an average study day.`,
        art: <Columns values={values} />,
        caption: weekly ? 'Each column is seven study days, as tall as their focus.' : 'Each column is a day you studied, as tall as its focus.',
      };
    }
    case 'earlyBird':
      return { line: `${pct(w.habits.earlyShare)} of your focus started before ${hourLabel(10)}.`, art: <Columns values={byHour} lit={(h) => h < 10} labels={hourTicks} />, caption: 'Your focus by the hour of the day.' };
    case 'nightOwl':
      return { line: `${pct(w.habits.lateShare)} of your focus started after ${hourLabel(20)}.`, art: <Columns values={byHour} lit={(h) => h >= 20} labels={hourTicks} />, caption: 'Your focus by the hour of the day.' };
    case 'weekendWarrior':
      return {
        line: `${pct(w.habits.weekendShare)} of your focus fell on Saturdays and Sundays.`,
        art: <Columns values={year.week.map((row) => row.reduce((a, b) => a + b))} lit={(d) => d >= 5} labels={DAYS_SHORT.map((text, at) => ({ at, text }))} />,
        caption: 'Your focus by the day of the week.',
      };
    case 'explorer':
      return {
        line: `You spread your time over ${w.habits.subjectCount} subjects.`,
        art: <Bars rows={w.subjects.slice(0, 7).map((s) => ({ key: s.subjectId!, name: subjectName(subjects, s.subjectId), value: formatDuration(s.focusedMs), share: s.focusedMs / w.subjects[0]!.focusedMs }))} />,
        caption: w.subjects.length > 7 ? 'The seven you gave the most time.' : 'Your time in each.',
      };
    case 'focused':
      return { line: `${w.epochs} epochs, each one finished.`, art: <Squares groups={[{ count: w.epochs, white: true }]} />, caption: 'Each square is an epoch you finished.' };
  }
}

/** Named bars against a shared track: a part of a whole, or of the longest. */
function Bars({ rows }: { rows: { key: string; name: string; value: string; share: number }[] }) {
  return (
    <ul className="wrap-bars">
      {rows.map((r, i) => (
        <li key={r.key} style={{ '--i': i } as CSSProperties}>
          <span>{r.name}</span>
          <span className="num">{r.value}</span>
          <i aria-hidden="true">
            <i style={{ width: `${r.share * 100}%` }} />
          </i>
        </li>
      ))}
    </ul>
  );
}

export function buildCards(w: WrapData, year: YearShape, subjects: Map<string, Subject>, now: number): Card[] {
  const name = (id?: string) => subjectName(subjects, id);
  const field = (id?: string) => subjects.get(id ?? '')?.colour ?? ('ink' as const);
  const startsLate = w.firstDay > new Date(w.year, 0, 1).getTime();
  const top = w.subjects[0];
  const tagged = w.subjects.reduce((sum, s) => sum + s.focusedMs, 0);
  const { hours, each } = hoursOf(w.focusedMs, [...w.subjects.map((s) => s.focusedMs), w.focusedMs - tagged]);
  const hoursText = plural(hours, 'hour');
  const cards: Card[] = [];

  cards.push({
    key: 'intro',
    field: 'accent',
    layout: 'centre',
    body: (
      <>
        <div className="ring-wrap">
          <YearRing days={year.days} />
          <h2>
            <span className="ring-year num">{w.year}</span>
            <span className="wrap-say">in focus</span>
          </h2>
        </div>
        <p className="wrap-note">
          One ray for each day {startsLate ? `since ${monthDay.format(w.firstDay)}` : w.partial ? 'so far' : 'of the year'}, as long as that day’s focus.
        </p>
      </>
    ),
  });

  const wholeDays = Math.floor(hours / 24);
  const restHours = hours % 24;
  cards.push({
    key: 'total',
    field: 'ink',
    layout: 'side',
    body: (
      <>
        <Text>
          <Title say="You focused for" size="huge">
            {hoursText}
          </Title>
          <p className="wrap-lead">
            {plural(w.epochs, 'epoch')}, over {plural(w.activeDays, 'day')}.
          </p>
          {wholeDays > 0 && (
            <p className="wrap-note">
              End to end, that is {plural(wholeDays, 'day')}
              {restHours ? ` and ${plural(restHours, 'hour')}` : ''}, night and day.
            </p>
          )}
        </Text>
        <Art caption={w.subjects.length ? 'Each square is one hour, in its subject’s colour.' : 'Each square is one hour.'}>
          <Squares groups={each.map((count, i) => ({ count, subject: subjects.get(w.subjects[i]?.subjectId ?? '') }))} />
        </Art>
      </>
    ),
  });

  if (top) {
    const shown = w.subjects.slice(0, w.subjects.length > 5 ? 4 : 5);
    const others = w.subjects.slice(shown.length);
    cards.push({
      key: 'subjects',
      field: field(top.subjectId),
      layout: 'full',
      body: (
        <ol className="bands">
          {shown.map((s, i) => (
            <li key={s.subjectId} className={`wrap-field-${field(s.subjectId)}`} style={{ flexGrow: s.focusedMs / top.focusedMs, '--i': i } as CSSProperties}>
              {i === 0 ? (
                <Text>
                  <Title say="Your most studied subject was">{name(s.subjectId)}</Title>
                  <p className="wrap-lead num">
                    {formatDuration(s.focusedMs)}, {plural(s.epochs, 'epoch')}
                  </p>
                </Text>
              ) : (
                <>
                  <span>{name(s.subjectId)}</span>
                  <span className="num">{formatDuration(s.focusedMs)}</span>
                </>
              )}
            </li>
          ))}
          {others.length > 0 && (
            <li className="wrap-field-ink" style={{ flexGrow: Math.min(1, others.reduce((sum, s) => sum + s.focusedMs, 0) / top.focusedMs), '--i': shown.length } as CSSProperties}>
              <span>{plural(others.length, 'other subject')}</span>
              <span className="num">{formatDuration(others.reduce((sum, s) => sum + s.focusedMs, 0))}</span>
            </li>
          )}
        </ol>
      ),
    });
  }

  if (w.topTopic) {
    const t = w.topTopic;
    const { values, weekly } = spread(year.topicDays);
    const back = year.topicDays.filter((n) => n > 0).length;
    cards.push({
      key: 'topic',
      field: field(t.subjectId),
      layout: 'stack',
      body: (
        <>
          <Text>
            <Title say="You kept coming back to">{t.topic}</Title>
            <p className="wrap-lead">
              {plural(t.epochs, 'epoch')} of {name(t.subjectId)}, on {plural(back, 'day')}.
            </p>
          </Text>
          <Art caption={`Its epochs, ${weekly ? 'week by week' : 'day by day'}.`}>
            <Columns
              values={values}
              labels={[
                { at: 0, text: shortDay.format(year.days[0]!.day) },
                { at: values.length - 1, text: shortDay.format(year.days.at(-1)!.day) },
              ]}
            />
          </Art>
        </>
      ),
    });
  }

  const why = evidence(w, year, subjects);
  cards.push({
    key: 'personality',
    field: 'accent',
    // A calendar of many weeks wants the whole width.
    layout: w.personality === 'steady' && year.days.length > 140 ? 'stack' : 'side',
    body: (
      <>
        <Text>
          <Title say="You study like">{PERSONALITY[w.personality]}</Title>
          <p className="wrap-lead">{why.line}</p>
        </Text>
        <Art caption={why.caption}>{why.art}</Art>
      </>
    ),
  });

  const goldRow = mondayFirst(w.golden.weekday);
  cards.push({
    key: 'golden',
    field: 'ink',
    layout: 'side',
    body: (
      <>
        <Text>
          <Title say="Your golden hour was">{`${DAYS[goldRow]}s at ${hourLabel(w.golden.hour)}`}</Title>
          <p className="wrap-lead">{formatDuration(w.golden.focusedMs)} in all. No other hour of the week held more.</p>
        </Text>
        <Art caption="Your week, hour by hour. The larger the dot, the more focus.">
          <WeekDots week={year.week} gold={{ row: goldRow, hour: w.golden.hour }} days={DAYS_SHORT} hour={hourLabel} />
        </Art>
      </>
    ),
  });

  cards.push({
    key: 'moments',
    field: 7,
    layout: 'stack',
    body: (
      <>
        <Text>
          <Title>High points</Title>
        </Text>
        <dl className="moments">
          <div>
            <BigDay sessions={year.bigDay} />
            <dt>Your biggest day</dt>
            <dd className="num">{formatDuration(w.bigDay.focusedMs)}</dd>
            <dd>{longDay.format(w.bigDay.day)}</dd>
          </div>
          <div>
            <Squares groups={[{ count: w.longestStreak, white: true }]} columns={Math.max(Math.min(w.longestStreak, 10), Math.ceil(Math.sqrt(w.longestStreak * 3)))} onFloor />
            <dt>Your longest streak</dt>
            <dd className="num">{plural(w.longestStreak, 'day')}</dd>
            <dd>{w.longestStreak > 1 ? 'in a row' : 'at a time'}</dd>
          </div>
          <div>
            <Columns values={year.months.map((m) => m.focusedMs)} lit={(m) => m === w.busiestMonth.month} />
            <dt>Your busiest month</dt>
            <dd>{MONTHS[w.busiestMonth.month]}</dd>
            <dd className="num">{formatDuration(w.busiestMonth.focusedMs)}</dd>
          </div>
        </dl>
      </>
    ),
  });

  if (w.plans && w.plans.planned > 0) {
    const p = w.plans;
    const rated = p.bySubject.filter((s) => s.planned > 0);
    const over = [...rated].sort((a, b) => b.planned - b.achieved - (a.planned - a.achieved))[0];
    const extra = [...rated].sort((a, b) => b.done - b.achieved - (a.done - a.achieved))[0];
    cards.push({
      key: 'plans',
      field: 4,
      layout: 'side',
      body: (
        <>
          <Text>
            <Title say="Of what you planned, you did" size="huge">
              {pct(p.achieved / p.planned)}
            </Title>
            <p className="wrap-lead">
              {p.achieved} of {plural(p.planned, 'epoch')}, over {plural(p.days, 'planned day')}.
            </p>
            {over && over.planned > over.achieved && (
              <p className="wrap-note">
                The widest gap was in {name(over.subjectId)}.
                {extra && extra.done > extra.achieved ? ` You went past the plan most in ${name(extra.subjectId)}.` : ''}
              </p>
            )}
          </Text>
          <Art caption={rated.length > 6 ? 'The six subjects you planned most.' : 'Done, out of what you planned.'}>
            <Bars rows={rated.slice(0, 6).map((s) => ({ key: s.subjectId, name: name(s.subjectId), value: `${s.achieved} of ${s.planned}`, share: s.achieved / s.planned }))} />
          </Art>
        </>
      ),
    });
  }

  if (w.growth && w.growth.toAverageMs !== w.growth.fromAverageMs) {
    const g = w.growth;
    const months = year.months.slice(g.fromMonth, g.toMonth + 1);
    const averages = months.map((m) => (m.days ? m.focusedMs / m.days : 0));
    const end = averages.length - 1;
    const labels: ColumnLabel[] = [
      { at: 0, text: formatDuration(g.fromAverageMs), above: true },
      { at: end, text: formatDuration(g.toAverageMs), above: true },
      { at: 0, text: MONTHS_SHORT[g.fromMonth]! },
      { at: end, text: MONTHS_SHORT[g.toMonth]! },
    ];
    cards.push({
      key: 'growth',
      field: 3,
      layout: 'stack',
      body: (
        <>
          <Text>
            <Title say={`An average study day ${g.toAverageMs > g.fromAverageMs ? 'grew' : 'went'} from`}>{`${formatDuration(g.fromAverageMs)} to ${formatDuration(g.toAverageMs)}`}</Title>
            <p className="wrap-lead">
              Between {MONTHS[g.fromMonth]} and {MONTHS[g.toMonth]}.{w.newSubjects > 0 && ` You took up ${plural(w.newSubjects, 'new subject')} along the way.`}
            </p>
          </Text>
          <Art caption="Your average study day, month by month.">
            <Columns values={averages} lit={(i) => i === 0 || i === end} labels={labels} />
          </Art>
        </>
      ),
    });
  }

  const inRing = w.subjects.filter((s) => year.days.some((d) => d.subjectId === s.subjectId)).slice(0, 5);
  cards.push({
    key: 'outro',
    field: 'ink',
    layout: 'side',
    body: (
      <>
        <Text>
          <Title>{`Your ${w.year}`}</Title>
          <dl className="wrap-facts">
            <div>
              <dt>Focused</dt>
              <dd className="num">{hoursText}</dd>
            </div>
            <div>
              <dt>Finished</dt>
              <dd className="num">{plural(w.epochs, 'epoch')}</dd>
            </div>
            {top && (
              <div>
                <dt>Most studied</dt>
                <dd>{name(top.subjectId)}</dd>
              </div>
            )}
            <div>
              <dt>Studied like</dt>
              <dd>{PERSONALITY[w.personality]}</dd>
            </div>
          </dl>
          <p className="wrap-note">
            {new Date(now).getFullYear() > w.year ? `Your next Wrapped opens on ${wrapOpens}.` : `It keeps counting until ${monthDay.format(new Date(w.year, 11, 31))}, and stays open through ${MONTHS[0]}.`}
          </p>
        </Text>
        <Art>
          <YearRing days={year.days} subjects={subjects} />
          {inRing.length > 0 && (
            <ul className="ring-key">
              {inRing.map((s) => (
                <li key={s.subjectId} style={{ '--subject': `var(--subject-${subjects.get(s.subjectId!)?.colour ?? 0})` } as CSSProperties}>
                  <i className="dot dot-subject" aria-hidden="true" />
                  {name(s.subjectId)}
                </li>
              ))}
            </ul>
          )}
        </Art>
      </>
    ),
  });

  return cards;
}

/** The biggest day's sessions where they lay on the clock, from the first start to the last end. */
function BigDay({ sessions }: { sessions: YearShape['bigDay'] }) {
  const from = sessions[0]?.startedAt ?? 0;
  const to = Math.max(from + 1, ...sessions.map((s) => s.endedAt));
  return (
    <div className="big-day" aria-hidden="true">
      <div className="big-day-track">
        {sessions.map((s, i) => (
          <i key={s.startedAt} style={{ left: `${((s.startedAt - from) / (to - from)) * 100}%`, width: `${((s.endedAt - s.startedAt) / (to - from)) * 100}%`, '--at': i / sessions.length } as CSSProperties} />
        ))}
      </div>
      <div className="big-day-ends num">
        <span>{formatTime(from)}</span>
        <span>{formatTime(to)}</span>
      </div>
    </div>
  );
}
