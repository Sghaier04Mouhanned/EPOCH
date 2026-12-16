// Development helpers, loaded only by the dev server (see main.tsx).
//
//   ?at=15:20   pin the app's clock to that time today (it keeps ticking)
//   ?day=2026-12-27   move the clock to that day (with ?at, to that time on it), e.g. to open Wrapped
//   ?seed       load fixtures/sample-backup.json (sessions, subjects, plans), moved so its last day is today
//   ?start      open with a focus session running (21:18 left), for the full-screen view
//   ?theme=light|dark|system   choose the theme, as Settings > Appearance does
//
// The sample is written by `uv run --project tools epoch-sample`. Its wall-clock
// times are re-read in this browser's time zone, and sessions after the
// (pinned) clock are left out so "today" stops at now.

import { ACTIVE_TIMER_KEY } from '../storage/activeTimer';
import { parseBackup } from '../storage/backup';
import { openPlanRepo, openSubjectRepo } from '../storage/db';
import { openSessionRepo, toStored } from '../storage/sessions';
import { dayKey } from '../study/plans';
import { themeStore, type ThemePref } from '../ui/theme';

export async function prepare(): Promise<{ now?: () => number }> {
  const params = new URLSearchParams(location.search);

  let offset = 0;
  const at = params.get('at')?.match(/^(\d{1,2}):(\d{2})$/);
  const day = params.get('day')?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (at || day) {
    const pinned = new Date();
    if (day) pinned.setFullYear(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
    if (at) pinned.setHours(Number(at[1]), Number(at[2]), 0, 0);
    offset = pinned.getTime() - Date.now();
  }
  const now = () => Date.now() + offset;

  if (params.has('seed')) {
    const { default: sample } = await import('../../fixtures/sample-backup.json');
    const parsed = parseBackup(JSON.stringify(sample));
    if (!parsed.ok) throw new Error(parsed.error);

    const last = new Date(Math.max(...parsed.sessions.map((s) => s.startedAt)));
    const lastDay = Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate());
    const today = new Date(now());
    const local = (t: number) => {
      const d = new Date(t);
      const dayShift = Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - lastDay) / 86_400_000);
      return new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + dayShift,
        d.getUTCHours(),
        d.getUTCMinutes(),
        d.getUTCSeconds(),
        d.getUTCMilliseconds(),
      ).getTime();
    };

    const sessions = parsed.sessions
      .map(({ id: _, ...s }) => toStored({ ...s, startedAt: local(s.startedAt), endedAt: local(s.endedAt) }))
      .filter((s) => s.endedAt <= now());
    await openSessionRepo().putMany(sessions);
    await openSubjectRepo().putMany(parsed.subjects);
    // Plan days move with their sessions: the sample's last day becomes today.
    const plans = parsed.plans
      .map((p) => ({ ...p, day: dayKey(local(Date.parse(`${p.day}T12:00:00Z`))) }))
      .filter((p) => p.day <= dayKey(now()));
    await openPlanRepo().putMany(plans);
  }

  if (params.has('start')) {
    const durationMs = 25 * 60_000;
    const startedAt = now() - (3 * 60 + 42) * 1000;
    localStorage.setItem(
      ACTIVE_TIMER_KEY,
      JSON.stringify({
        phase: 'focus',
        completedInCycle: 0,
        countdown: { status: 'running', durationMs, startedAt, endsAt: startedAt + durationMs },
      }),
    );
  }

  const theme = params.get('theme');
  if (theme === 'light' || theme === 'dark' || theme === 'system') themeStore.set(theme as ThemePref);

  return { now: offset ? now : undefined };
}
