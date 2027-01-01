# Epoch

A Pomodoro study timer with stats. It runs entirely in your browser: no account, no server,
your history stays on your device. Installable as an app and works offline.

**Use it:** https://epoch.mouhannedsghaier2004.workers.dev

> Status: timer, stats, settings, backups, sounds and notifications, light and dark themes,
> offline install, subjects and daily plans, and a year-end Wrapped.

## What it does

- **Timer.** Focus sessions ("epochs") with short breaks and a long break every few. While focus
  runs, the countdown fills the window with only a Pause button, over a level that sinks as time
  passes, inside a dial, over a ruler, or on its own (Settings > Appearance).
- **Subjects and plans.** Name your subjects (Math, Physics) with free-text topics (Integrals),
  and plan each day: which subjects, which topics, how many epochs. You choose what to study next;
  each finished epoch is saved with the subject and topic you had picked.
- **Exam dates.** Give a subject an exam date and the Timer counts down to the nearest two, with
  the time you have put toward each and the days you studied on; planning offers those subjects
  first.
- **History you can fix.** Open any session from the last week to give it the right subject or
  topic, or delete it. Time studied away from the timer can be added as a session, marked Added.
- **Stats.** Time per day, split by subject, with your average, streak and busiest hours, and how
  your plans compared with what you did. Pick a subject to see it alone on every chart.
- **Wrapped.** Once a year, on 27 December, a story of your calendar year, each part drawn from
  your own days: total focus, top subjects and topic, study personality, golden hour, biggest day,
  streak, plans and growth. It
  stays open through January, is computed in your browser and is never shared.

## Epoch Wrapped

Your year in focus, one card at a time. It opens on **27 December** and stays until the end of
January; the rest of the year it waits. It needs at least 20 completed epochs in the year.

| | | | |
|:-:|:-:|:-:|:-:|
| ![2026 in focus: a ring with one ray for each day](docs/wrapped/1-intro.png) | ![You focused for 64 hours: 143 epochs, over 18 days, one square for each hour](docs/wrapped/2-total.png) | ![Your most studied subject was History, 20 h 15 m, above a band for each other subject](docs/wrapped/3-subject.png) | ![You study like The Steady One: 18 of 21 days](docs/wrapped/4-personality.png) |

<sub>Cards from the sample history in `fixtures/`. Ten in all: the year, total, subjects, top topic,
personality, golden hour, high points, plans against what was done, growth and a summary. A card
with nothing to say is left out.</sub>

## How it works

```
src/engine/     Timer logic in plain TypeScript, no UI code
  countdown.ts    one countdown, computed from timestamps (stays accurate in background tabs)
  pomodoro.ts     focus → short break cycle, long break every N sessions, session records
  schedule.ts     the next phases with projected clock times
src/study/      subjects, topics and day plans, and how epochs count toward a plan
src/storage/    localStorage (settings, running timer) and IndexedDB (sessions, subjects, plans)
src/app/        the timer store, browser wiring (ticks, tab sync) and React hooks
src/alerts/     end-of-phase chime and notification, played by exactly one open tab
src/stats/      day totals, streaks, ranges, weekday and hour breakdowns, subjects, Wrapped
src/ui/         the React screens
tools/          Python tooling: study report, Wrapped, chimes, icons, sample history
fixtures/       sample-backup.json, written by tools/ and used in development and tests
tests/          Vitest tests
```

The timer never counts ticks. It stores when the current phase ends and derives the remaining
time from the clock, so throttled tabs, sleep and page refreshes don't make it drift. The engine
is a pure reducer: given a state, an action and the current time, it returns the next state and,
when a phase ends, a record of the session for stats.

## Development

Requires Node 22+ and, for the tooling, [uv](https://docs.astral.sh/uv/).

```bash
npm install
npm run dev        # local dev server
npm test           # engine tests
npm run build      # production build into dist/
```

To see the interface with realistic data, open the dev server with
`http://localhost:5173/?seed&at=15:20`: `seed` loads three weeks of sample history into this
browser, and `at` pins the clock to that time today. Add `day=2026-12-27` to move the clock to
another day, for example to open Wrapped: `/?seed&day=2026-12-27&at=20:00#/wrapped`. These exist
only in development builds.

Python tooling lives in [`tools/`](tools/README.md). The one you'd use day to day is the study
report, which reads a backup downloaded from Settings:

```bash
uv run --project tools epoch-stats epoch-backup-2026-10-24.json --days 30
```

`epoch-wrap` prints the same year in review as the app's Wrapped, from a backup:

```bash
uv run --project tools epoch-wrap epoch-backup-2026-12-09.json --year 2026
```

The others build the app's assets (`epoch-chime`, `epoch-icons`, `epoch-sample`) and are covered by
`uv run --project tools pytest tools`. The app and the Python reports compute the same figures; a
contract test in each language checks them against `fixtures/sample-stats-30d.json` and
`fixtures/sample-wrap-2026.json`.

## Deployment

Epoch is a static site: `npm run build` writes everything to `dist/`. It is served by Cloudflare
Workers as static assets ([`wrangler.jsonc`](wrangler.jsonc), no server code), connected to this
repository so every push to `main` deploys.

| Setting in Cloudflare | Value |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |

[`public/_headers`](public/_headers) sets the caching and security headers, including a strict
Content Security Policy. To try the built site with those headers locally:
`npm run preview:headers` (serves on port 4175). `npx wrangler deploy --dry-run` checks the
deploy config without uploading.

## Design

The visual base is [`DESIGN.md`](DESIGN.md), a single-accent design system modelled on
Linear's design language, refined for app screens, in a dark and a light theme (Settings >
Appearance: System, Light or Dark). Epoch is not affiliated with Linear.

## License

[MIT](LICENSE). Third-party material is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
