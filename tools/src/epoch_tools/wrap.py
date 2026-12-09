"""Print your Epoch Wrapped for a year from an Epoch backup file.

The same year in review as the app's Wrapped story, by the same rules
(src/stats/wrap.ts): total focus, top subjects and topic, study personality,
golden hour, biggest day, longest streak, plans against what was done, and
growth. A contract test in both languages checks the two agree on the sample.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta, tzinfo
from pathlib import Path

from epoch_tools.stats import HOUR, Session, duration, js_round, load, local, plural

MIN_WRAP_EPOCHS = 20
MAX_TOPIC = 80
MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]  # fmt: skip
WEEKDAYS_SUNDAY_FIRST = [
    "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
]  # fmt: skip
PERSONALITIES = {
    "steady": "The Steady One",
    "marathoner": "The Marathoner",
    "earlyBird": "The Early Bird",
    "nightOwl": "The Night Owl",
    "weekendWarrior": "The Weekend Warrior",
    "explorer": "The Explorer",
    "focused": "The Focused One",
}


@dataclass(frozen=True)
class Subject:
    id: str
    name: str
    created_at: int


@dataclass(frozen=True)
class PlanItem:
    id: str
    subject_id: str
    topic: str | None
    epochs: int


@dataclass(frozen=True)
class DayPlan:
    day: str  # YYYY-MM-DD, local
    items: list[PlanItem]


@dataclass
class SubjectTime:
    subject_id: str
    focused_ms: int = 0
    epochs: int = 0
    topics: dict[str, list] = field(default_factory=dict)  # key -> [topic, focused_ms]


def clean_topic(topic: str | None) -> str | None:
    """As the app stores a topic: single spaces, trimmed, at most 80 characters."""
    t = re.sub(r"\s+", " ", topic or "").strip()[:MAX_TOPIC].strip()
    return t or None


def topic_key(topic: str | None) -> str:
    return (clean_topic(topic) or "").lower()


def load_study(path: Path) -> tuple[list[Session], list[Subject], list[DayPlan]]:
    """Sessions, subjects and plans from a backup, cleaned as the app's import cleans them."""
    sessions, _ = load(path)
    data = json.loads(path.read_text(encoding="utf-8"))
    subjects: list[Subject] = []
    plans: list[DayPlan] = []
    if data.get("version") == 2:
        for s in data.get("subjects", []):
            if (
                isinstance(s, dict)
                and isinstance(s.get("id"), str)
                and isinstance(s.get("name"), str)
            ):
                subjects.append(Subject(s["id"], s["name"], int(s.get("createdAt") or 0)))
        known = {s.id for s in subjects}
        for p in data.get("plans", []):
            if not isinstance(p, dict) or not isinstance(p.get("day"), str):
                continue
            items = [
                PlanItem(i["id"], i["subjectId"], i.get("topic"), i["epochs"])
                for i in p.get("items", [])
                if isinstance(i, dict) and i.get("subjectId") in known
            ]
            if items:
                plans.append(DayPlan(p["day"], items))
        # A subject the file does not define is dropped, with its topic.
        sessions = [
            s
            if s.subject_id is None or s.subject_id in known
            else Session(s.phase, s.started_at, s.ended_at, s.planned_ms, s.actual_ms, s.completed)
            for s in sessions
        ]
    else:
        sessions = [
            Session(s.phase, s.started_at, s.ended_at, s.planned_ms, s.actual_ms, s.completed)
            for s in sessions
        ]
    return sessions, subjects, sorted(plans, key=lambda p: p.day)


def time_by_subject(focus: list[Session]) -> list[dict]:
    """Focus per subject, most time first, each with its topics (src/stats/subjects.ts)."""
    rows: dict[str, SubjectTime] = {}
    for s in focus:
        if not s.subject_id:
            continue
        row = rows.setdefault(s.subject_id, SubjectTime(s.subject_id))
        row.focused_ms += s.actual_ms
        if s.completed:
            row.epochs += 1
        topic = clean_topic(s.topic)
        if topic:
            row.topics.setdefault(topic_key(topic), [topic, 0])[1] += s.actual_ms
    ordered = sorted(rows.values(), key=lambda r: -r.focused_ms)
    return [
        {
            "subjectId": r.subject_id,
            "focusedMs": r.focused_ms,
            "epochs": r.epochs,
            "topics": [
                {"topic": t, "focusedMs": ms}
                for t, ms in sorted(r.topics.values(), key=lambda x: -x[1])
            ],
        }
        for r in ordered
    ]


def plan_progress(plan: DayPlan, sessions: list[Session]) -> dict[str, int]:
    """Completed epochs counted toward each plan item, matched as the Timer screen matches them."""
    done = {i.id: 0 for i in plan.items}
    for s in sessions:
        if s.phase != "focus" or not s.completed or not s.subject_id:
            continue
        key = topic_key(s.topic)
        candidates = [
            i for i in plan.items if i.subject_id == s.subject_id and topic_key(i.topic) == key
        ] + [i for i in plan.items if i.subject_id == s.subject_id and not i.topic and key != ""]
        if not candidates:
            continue
        open_item = next((i for i in candidates if done[i.id] < i.epochs), candidates[0])
        done[open_item.id] += 1
    return done


def plan_vs_reality(plans: list[DayPlan], sessions: list[Session], tz: tzinfo | None) -> dict:
    by_day: dict[str, list[Session]] = {}
    for s in sessions:
        by_day.setdefault(local(s.started_at, tz).date().isoformat(), []).append(s)
    subjects: dict[str, dict] = {}
    planned = achieved = days_done = 0
    for plan in plans:
        done = plan_progress(plan, by_day.get(plan.day, []))
        planned += sum(i.epochs for i in plan.items)
        achieved += sum(min(done[i.id], i.epochs) for i in plan.items)
        if all(done[i.id] >= i.epochs for i in plan.items):
            days_done += 1
        for i in plan.items:
            row = subjects.setdefault(
                i.subject_id, {"subjectId": i.subject_id, "planned": 0, "achieved": 0, "done": 0}
            )
            row["planned"] += i.epochs
            row["achieved"] += min(done[i.id], i.epochs)
            row["done"] += done[i.id]
    return {
        "days": len(plans),
        "daysDone": days_done,
        "planned": planned,
        "achieved": achieved,
        "bySubject": sorted(subjects.values(), key=lambda r: -r["planned"]),
    }


def choose_personality(h: dict) -> str:
    """The first pattern that fits, strongest habits first."""
    if h["activeShare"] >= 0.7:
        return "steady"
    if h["averagePerActiveDayMs"] >= 4 * HOUR:
        return "marathoner"
    if h["earlyShare"] >= 0.4:
        return "earlyBird"
    if h["lateShare"] >= 0.3:
        return "nightOwl"
    if h["weekendShare"] >= 0.4:
        return "weekendWarrior"
    if h["subjectCount"] >= 5:
        return "explorer"
    return "focused"


def compute_wrap(
    all_sessions: list[Session],
    all_plans: list[DayPlan],
    subjects: list[Subject],
    year: int,
    now: datetime,
    tz: tzinfo | None = None,
) -> dict | None:
    """The year's Wrapped as the app computes it, or None below MIN_WRAP_EPOCHS epochs."""
    start = datetime(year, 1, 1, tzinfo=tz)
    end = datetime(year + 1, 1, 1, tzinfo=tz)
    from_ms, end_ms, now_ms = (int(d.timestamp() * 1000) for d in (start, end, now))
    sessions = [
        s for s in all_sessions if from_ms <= s.started_at < end_ms and s.started_at <= now_ms
    ]
    focus = [s for s in sessions if s.phase == "focus"]
    epochs = sum(1 for s in focus if s.completed)
    if epochs < MIN_WRAP_EPOCHS:
        return None

    focused_ms = sum(s.actual_ms for s in focus)
    first_day = min(local(s.started_at, tz).date() for s in focus)
    last_day = min(now.date(), date(year, 12, 31))
    days_elapsed = max(0, (last_day - first_day).days + 1)

    per_day: dict[date, int] = {}
    per_month = [0] * 12
    active_per_month: list[set[date]] = [set() for _ in range(12)]
    grid = [[0] * 24 for _ in range(7)]  # Monday first
    early = late = weekend = 0
    for s in focus:
        dt = local(s.started_at, tz)
        d = dt.date()
        per_day[d] = per_day.get(d, 0) + s.actual_ms
        per_month[dt.month - 1] += s.actual_ms
        active_per_month[dt.month - 1].add(d)
        grid[dt.weekday()][dt.hour] += s.actual_ms
        early += s.actual_ms if dt.hour < 10 else 0
        late += s.actual_ms if dt.hour >= 20 else 0
        weekend += s.actual_ms if dt.weekday() >= 5 else 0
    active_days = len(per_day)

    subject_rows = time_by_subject(focus)

    topics: dict[tuple[str, str], dict] = {}
    for s in focus:
        topic = clean_topic(s.topic)
        if not s.subject_id or not topic:
            continue
        t = topics.setdefault(
            (s.subject_id, topic_key(topic)),
            {"subjectId": s.subject_id, "topic": topic, "epochs": 0, "focusedMs": 0},
        )
        t["epochs"] += 1 if s.completed else 0
        t["focusedMs"] += s.actual_ms
    top_topic = min(topics.values(), key=lambda t: (-t["epochs"], -t["focusedMs"]), default=None)

    golden = {"weekday": 0, "hour": 0, "focusedMs": -1}
    for w, row in enumerate(grid):
        for h, ms in enumerate(row):
            if ms > golden["focusedMs"]:
                # Report the weekday as JavaScript numbers it: 0 is Sunday.
                golden = {"weekday": 0 if w == 6 else w + 1, "hour": h, "focusedMs": ms}

    big_day, big_ms = min(per_day.items(), key=lambda x: (-x[1], x[0]))
    busiest = {"month": 0, "focusedMs": -1}
    for m, ms in enumerate(per_month):
        if ms > busiest["focusedMs"]:
            busiest = {"month": m, "focusedMs": ms}

    done_days = sorted({local(s.started_at, tz).date() for s in focus if s.completed})
    longest = run = 0
    prev = None
    for d in done_days:
        run = run + 1 if prev is not None and d - prev == timedelta(days=1) else 1
        longest = max(longest, run)
        prev = d

    plans = [p for p in all_plans if p.day.startswith(f"{year}-") and p.items]
    reality = plan_vs_reality(plans, sessions, tz) if plans else None

    months = [(m, len(days)) for m, days in enumerate(active_per_month) if days]
    growth = None
    if len(months) >= 2 and months[-1][0] - months[0][0] >= 2:
        (fm, fdays), (tm, tdays) = months[0], months[-1]
        growth = {
            "fromMonth": fm,
            "fromAverageMs": js_round(per_month[fm] / fdays),
            "toMonth": tm,
            "toAverageMs": js_round(per_month[tm] / tdays),
        }

    habits = {
        "activeShare": active_days / days_elapsed,
        "averagePerActiveDayMs": focused_ms / active_days,
        "earlyShare": early / focused_ms,
        "lateShare": late / focused_ms,
        "weekendShare": weekend / focused_ms,
        "subjectCount": len(subject_rows),
    }
    used = {r["subjectId"] for r in subject_rows}
    return {
        "year": year,
        "partial": now_ms < end_ms,
        "focusedMs": focused_ms,
        "epochs": epochs,
        "activeDays": active_days,
        "daysElapsed": days_elapsed,
        "firstDay": first_day.isoformat(),
        "subjects": subject_rows,
        "topTopic": top_topic,
        "personality": choose_personality(habits),
        "habits": habits,
        "golden": golden,
        "bigDay": {"day": big_day.isoformat(), "focusedMs": big_ms},
        "longestStreak": longest,
        "busiestMonth": busiest,
        "plans": reality,
        "growth": growth,
        "newSubjects": sum(
            1 for s in subjects if from_ms <= s.created_at < end_ms and s.id in used
        ),
    }


def hours(ms: float) -> str:
    return plural(js_round(ms / HOUR), "hour")


def percent(x: float) -> str:
    return f"{js_round(x * 100)}%"


def render(w: dict, subjects: list[Subject]) -> str:
    names = {s.id: s.name for s in subjects}
    so_far = ", so far" if w["partial"] else ""
    lines = [f"Epoch Wrapped {w['year']}{so_far}", ""]
    lines += [
        f"  Focused          {hours(w['focusedMs'])} ({duration(w['focusedMs'])})",
        f"  Epochs           {w['epochs']}",
        f"  Days with focus  {w['activeDays']} of {w['daysElapsed']}"
        f" ({percent(w['habits']['activeShare'])})",
        f"  Personality      {PERSONALITIES[w['personality']]}",
        f"  Golden hour      {WEEKDAYS_SUNDAY_FIRST[w['golden']['weekday']]}s"
        f" at {w['golden']['hour']:02d}:00",
        f"  Biggest day      {date.fromisoformat(w['bigDay']['day']):%a %d %b},"
        f" {duration(w['bigDay']['focusedMs'])}",
        f"  Longest streak   {plural(w['longestStreak'], 'day')}",
        f"  Busiest month    {MONTHS[w['busiestMonth']['month']]},"
        f" {duration(w['busiestMonth']['focusedMs'])}",
    ]
    if w["subjects"]:
        lines += ["", "Top subjects"]
        for i, r in enumerate(w["subjects"][:5], 1):
            name = names.get(r["subjectId"], r["subjectId"])
            share = percent(r["focusedMs"] / w["focusedMs"])
            lines.append(
                f"  {i}. {name:<20} {duration(r['focusedMs']):>10}  {share:>4}"
                f"  {plural(r['epochs'], 'epoch')}"
            )
    if w["topTopic"]:
        t = w["topTopic"]
        lines += [
            "",
            f"Top topic: {t['topic']} ({names.get(t['subjectId'], t['subjectId'])}),"
            f" {plural(t['epochs'], 'epoch')}",
        ]
    if w["plans"]:
        p = w["plans"]
        lines += [
            "",
            f"Plans: {p['achieved']} of {p['planned']} planned epochs done"
            f" ({percent(p['achieved'] / p['planned'])}),"
            f" whole plan done on {p['daysDone']} of {plural(p['days'], 'planned day')}",
        ]
    if w["growth"]:
        g = w["growth"]
        lines += [
            "",
            f"Growth: {duration(g['fromAverageMs'])} a study day in {MONTHS[g['fromMonth']]},"
            f" {duration(g['toAverageMs'])} in {MONTHS[g['toMonth']]}",
        ]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("backup", type=Path, help="a backup file from Settings > Backup")
    parser.add_argument("--year", type=int, help="the year to wrap (default: this year)")
    parser.add_argument(
        "--today", type=date.fromisoformat, help="count up to the end of this day, YYYY-MM-DD"
    )
    parser.add_argument("--json", action="store_true", help="print the figures as JSON")
    parser.add_argument(
        "--utc", action="store_true", help="read times in UTC, not this computer's zone"
    )
    args = parser.parse_args(argv)

    try:
        sessions, subjects, plans = load_study(args.backup)
    except (OSError, ValueError) as e:
        print(f"epoch-wrap: {e}", file=sys.stderr)
        return 1
    tz = UTC if args.utc else None
    today = args.today or date.today()
    now = datetime.combine(today, time(23, 59), tz)
    year = args.year or today.year
    w = compute_wrap(sessions, plans, subjects, year, now, tz)
    if w is None:
        print(f"epoch-wrap: Wrapped needs {MIN_WRAP_EPOCHS} completed epochs in {year}.")
        return 0
    print(json.dumps(w, indent=1) if args.json else render(w, subjects))
    return 0


if __name__ == "__main__":
    sys.exit(main())
