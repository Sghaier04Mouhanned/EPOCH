// Epoch Wrapped: the year as a story of full-screen cards. Private by design:
// computed in this browser from this browser's history, with no sharing.
// Tap the right or left half, or use the arrow keys; Escape closes.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { WrapData } from '../stats/wrap';
import type { Subject } from '../study/subjects';
import { formatDuration, plural } from './format';

const MONTHS = Array.from({ length: 12 }, (_, m) => new Intl.DateTimeFormat(undefined, { month: 'long' }).format(new Date(2026, m, 1)));
const WEEKDAYS_PLURAL = Array.from({ length: 7 }, (_, d) => `${new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(new Date(2026, 0, 4 + d))}s`);
const hourLabel = new Intl.DateTimeFormat(undefined, { hour: 'numeric' });
const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' });

const hours = (ms: number) => Math.round(ms / 3_600_000);
const pct = (x: number) => `${Math.round(x * 100)}%`;

interface Card {
  key: string;
  /** Background field: a wrap palette index (0-7), or 'accent' / 'ink'. */
  field: number | 'accent' | 'ink';
  body: ReactNode;
}

const PERSONALITY: Record<WrapData['personality'], { title: string; line: (w: WrapData) => string }> = {
  steady: { title: 'The Steady One', line: (w) => `You studied on ${pct(w.habits.activeShare)} of days. Showing up was your superpower.` },
  marathoner: { title: 'The Marathoner', line: (w) => `When you sat down, you stayed: ${formatDuration(w.habits.averagePerActiveDayMs)} on an average study day.` },
  earlyBird: { title: 'The Early Bird', line: (w) => `${pct(w.habits.earlyShare)} of your focus happened before 10 AM.` },
  nightOwl: { title: 'The Night Owl', line: (w) => `${pct(w.habits.lateShare)} of your focus happened after 8 PM.` },
  weekendWarrior: { title: 'The Weekend Warrior', line: (w) => `${pct(w.habits.weekendShare)} of your focus landed on Saturdays and Sundays.` },
  explorer: { title: 'The Explorer', line: (w) => `You spread your time across ${w.habits.subjectCount} subjects.` },
  focused: { title: 'The Focused One', line: (w) => `${w.epochs} epochs, one at a time.` },
};

function buildCards(w: WrapData, subjects: Map<string, Subject>, now: number): Card[] {
  const name = (id?: string) => (id ? (subjects.get(id)?.name ?? 'A subject you archived') : 'No subject');
  const colour = (id?: string) => (id ? (subjects.get(id)?.colour ?? 'ink') : 'ink');
  const cards: Card[] = [];

  const yearStart = new Date(w.year, 0, 1).getTime();
  const yearEnd = new Date(w.year + 1, 0, 1).getTime();
  const yearDone = Math.min(1, (Math.min(now, yearEnd) - yearStart) / (yearEnd - yearStart));
  cards.push({
    key: 'intro',
    field: 'accent',
    body: (
      <>
        <YearRing fraction={yearDone} />
        <p className="wrap-kicker">Epoch Wrapped</p>
        <h2 className="wrap-huge num">{w.year}</h2>
        <p className="wrap-lead">Your year in focus.</p>
        {w.partial && <p className="wrap-note">So far, up to {shortDate.format(now)}.</p>}
      </>
    ),
  });

  cards.push({
    key: 'total',
    field: 'ink',
    body: (
      <>
        <p className="wrap-kicker">You focused for</p>
        <h2 className="wrap-huge num">
          {hours(w.focusedMs)} <span className="wrap-unit">hours</span>
        </h2>
        <p className="wrap-lead">
          {w.epochs} epochs across {plural(w.activeDays, 'day')}.
        </p>
        <p className="wrap-note">
          That is {pct(w.activeDays / w.daysElapsed)} of the days{' '}
          {w.firstDay > new Date(w.year, 0, 1).getTime() ? `since your first epoch on ${shortDate.format(w.firstDay)}` : w.partial ? 'so far' : 'of the year'}.
        </p>
      </>
    ),
  });

  const top = w.subjects[0];
  if (top) {
    cards.push({
      key: 'subjects',
      field: colour(top.subjectId),
      body: (
        <>
          <p className="wrap-kicker">Your number one subject</p>
          <h2 className="wrap-big">{name(top.subjectId)}</h2>
          <p className="wrap-lead num">
            {formatDuration(top.focusedMs)} · {plural(top.epochs, 'epoch')}
          </p>
          {w.subjects.length > 1 && (
            <ol className="wrap-list" start={2}>
              {w.subjects.slice(1, 5).map((s, i) => (
                <li key={s.subjectId} style={{ '--i': i + 3 } as CSSProperties}>
                  <span>{name(s.subjectId)}</span>
                  <span className="num">{formatDuration(s.focusedMs)}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      ),
    });
  }

  if (w.topTopic) {
    cards.push({
      key: 'topic',
      field: colour(w.topTopic.subjectId),
      body: (
        <>
          <p className="wrap-kicker">You kept coming back to</p>
          <h2 className="wrap-big">{w.topTopic.topic}</h2>
          <p className="wrap-lead">
            {plural(w.topTopic.epochs, 'epoch')} of {name(w.topTopic.subjectId)}.
          </p>
        </>
      ),
    });
  }

  const persona = PERSONALITY[w.personality];
  cards.push({
    key: 'personality',
    field: 'accent',
    body: (
      <>
        <p className="wrap-kicker">Your study personality</p>
        <h2 className="wrap-big">{persona.title}</h2>
        <p className="wrap-lead">{persona.line(w)}</p>
      </>
    ),
  });

  cards.push({
    key: 'golden',
    field: 'ink',
    body: (
      <>
        <p className="wrap-kicker">Your golden hour</p>
        <h2 className="wrap-big">
          {WEEKDAYS_PLURAL[w.golden.weekday]}, {hourLabel.format(new Date(2026, 0, 5, w.golden.hour))}
        </h2>
        <p className="wrap-lead">No hour of the week held more of your focus.</p>
      </>
    ),
  });

  cards.push({
    key: 'moments',
    field: 7,
    body: (
      <>
        <p className="wrap-kicker">Big moments</p>
        <dl className="wrap-facts">
          <div style={{ '--i': 1 } as CSSProperties}>
            <dt>Biggest day</dt>
            <dd>
              {dayLabel.format(w.bigDay.day)} · <span className="num">{formatDuration(w.bigDay.focusedMs)}</span>
            </dd>
          </div>
          <div style={{ '--i': 2 } as CSSProperties}>
            <dt>Longest streak</dt>
            <dd className="num">{plural(w.longestStreak, 'day')} in a row</dd>
          </div>
          <div style={{ '--i': 3 } as CSSProperties}>
            <dt>Busiest month</dt>
            <dd>
              {MONTHS[w.busiestMonth.month]} · <span className="num">{formatDuration(w.busiestMonth.focusedMs)}</span>
            </dd>
          </div>
        </dl>
      </>
    ),
  });

  if (w.plans && w.plans.planned > 0) {
    const p = w.plans;
    const rated = p.bySubject.filter((s) => s.planned > 0).map((s) => ({ ...s, share: s.achieved / s.planned }));
    const over = [...rated].sort((a, b) => b.planned - b.achieved - (a.planned - a.achieved))[0];
    const extra = [...rated].sort((a, b) => b.done - b.achieved - (a.done - a.achieved))[0];
    cards.push({
      key: 'plans',
      field: 4,
      body: (
        <>
          <p className="wrap-kicker">Plan vs reality</p>
          <h2 className="wrap-big num">{pct(p.achieved / p.planned)}</h2>
          <p className="wrap-lead">
            of what you planned, done: {p.achieved} of {plural(p.planned, 'epoch')} over {plural(p.days, 'planned day')}.
          </p>
          {over && over.planned > over.achieved && (
            <p className="wrap-note">
              The widest gap was in {name(over.subjectId)}.
              {extra && extra.done > extra.achieved ? ` You went past the plan most in ${name(extra.subjectId)}.` : ''}
            </p>
          )}
        </>
      ),
    });
  }

  if (w.growth && w.growth.toAverageMs !== w.growth.fromAverageMs) {
    const g = w.growth;
    const up = g.toAverageMs > g.fromAverageMs;
    cards.push({
      key: 'growth',
      field: 3,
      body: (
        <>
          <p className="wrap-kicker">{up ? 'You grew' : 'Your rhythm changed'}</p>
          <h2 className="wrap-big num">
            {formatDuration(g.fromAverageMs)} → {formatDuration(g.toAverageMs)}
          </h2>
          <p className="wrap-lead">
            on an average study day, from {MONTHS[g.fromMonth]} to {MONTHS[g.toMonth]}.
          </p>
          {w.newSubjects > 0 && <p className="wrap-note">You took up {plural(w.newSubjects, 'new subject')} this year.</p>}
        </>
      ),
    });
  }

  cards.push({
    key: 'outro',
    field: 'accent',
    body: (
      <>
        <p className="wrap-kicker">{w.year}, in short</p>
        <dl className="wrap-facts wrap-summary">
          <div style={{ '--i': 1 } as CSSProperties}>
            <dt>Focused</dt>
            <dd className="num">{hours(w.focusedMs)} hours</dd>
          </div>
          <div style={{ '--i': 2 } as CSSProperties}>
            <dt>Epochs</dt>
            <dd className="num">{w.epochs}</dd>
          </div>
          {top && (
            <div style={{ '--i': 3 } as CSSProperties}>
              <dt>Top subject</dt>
              <dd>{name(top.subjectId)}</dd>
            </div>
          )}
          <div style={{ '--i': 4 } as CSSProperties}>
            <dt>Personality</dt>
            <dd>{persona.title}</dd>
          </div>
        </dl>
        <p className="wrap-lead">{w.partial ? 'And the year is not over yet.' : `See you in ${w.year + 1}.`}</p>
      </>
    ),
  });

  return cards;
}

/** Epoch's mark, enlarged: a ring filled as far as the year has gone. */
function YearRing({ fraction }: { fraction: number }) {
  const r = 70;
  const length = 2 * Math.PI * r;
  return (
    <svg className="wrap-ring" viewBox="0 0 160 160" aria-hidden="true">
      <circle cx="80" cy="80" r={r} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="14" />
      <circle
        cx="80"
        cy="80"
        r={r}
        fill="none"
        stroke="#ffffff"
        strokeWidth="14"
        strokeLinecap="round"
        strokeDasharray={`${length * fraction} ${length}`}
        transform="rotate(-90 80 80)"
      />
    </svg>
  );
}

export function Wrapped(props: { wrap: WrapData; subjects: Subject[]; now: number; onClose: () => void }) {
  const cards = buildCards(props.wrap, new Map(props.subjects.map((s) => [s.id, s])), props.now);
  const [index, setIndex] = useState(0);
  const card = cards[Math.min(index, cards.length - 1)]!;
  const closeRef = useRef<HTMLButtonElement>(null);
  const last = index >= cards.length - 1;

  const next = () => (last ? props.onClose() : setIndex((i) => Math.min(cards.length - 1, i + 1)));
  const prev = () => setIndex((i) => Math.max(0, i - 1));

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // No focus ring for this programmatic move (opening by mouse should not leave one).
    closeRef.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    document.body.classList.add('is-locked');
    return () => {
      document.body.classList.remove('is-locked');
      previous?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowRight' || (e.key === ' ' && !(e.target as HTMLElement).closest('button'))) {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prev();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        props.onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className={`wrapped wrap-field-${card.field}`} role="dialog" aria-modal="true" aria-label={`Epoch Wrapped ${props.wrap.year}`}>
      <div className="wrap-progress" aria-hidden="true">
        {cards.map((c, i) => (
          <span key={c.key} className={i <= index ? 'is-seen' : undefined} />
        ))}
      </div>
      <button ref={closeRef} type="button" className="wrap-close" onClick={props.onClose}>
        Close
      </button>

      <button type="button" className="wrap-zone wrap-zone-prev" onClick={prev} disabled={index === 0} aria-label="Previous card" />
      <button type="button" className="wrap-zone wrap-zone-next" onClick={next} aria-label={last ? 'Close Wrapped' : 'Next card'} />

      <section key={card.key} className="wrap-card" aria-live="polite" aria-roledescription="card">
        <p className="sr-only">
          Card {index + 1} of {cards.length}
        </p>
        {card.body}
      </section>

      <p className="wrap-hint" aria-hidden="true">
        {last ? 'Tap to close' : index === 0 ? 'Tap or press → to begin' : `${index + 1} / ${cards.length}`}
      </p>
    </div>
  );
}
