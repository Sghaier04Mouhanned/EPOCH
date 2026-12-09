import json
from datetime import UTC, datetime
from pathlib import Path

from epoch_tools.stats import MIN, Session
from epoch_tools.wrap import (
    MIN_WRAP_EPOCHS,
    DayPlan,
    PlanItem,
    Subject,
    choose_personality,
    compute_wrap,
    load_study,
    main,
    plan_progress,
    render,
)

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"
NOW = datetime(2026, 12, 8, 20, tzinfo=UTC)


def focus(m: int, d: int, h: int, subject: str | None = None, topic: str | None = None) -> Session:
    start = int(datetime(2026, m, d, h, tzinfo=UTC).timestamp() * 1000)
    return Session("focus", start, start + 25 * MIN, 25 * MIN, 25 * MIN, True, subject, topic)


def test_matches_the_contract_shared_with_the_app():
    """The TypeScript tests check the same file (tests/wrapContract.test.ts)."""
    sessions, subjects, plans = load_study(FIXTURES / "sample-backup.json")
    expected = json.loads((FIXTURES / "sample-wrap-2026.json").read_text(encoding="utf-8"))
    now = datetime(2026, 10, 24, 23, 59, tzinfo=UTC)
    assert compute_wrap(sessions, plans, subjects, 2026, now, UTC) == expected


def test_needs_enough_completed_epochs():
    few = [focus(3, 1 + i, 9) for i in range(MIN_WRAP_EPOCHS - 1)]
    assert compute_wrap(few, [], [], 2026, NOW, UTC) is None


def test_follows_the_app_rules_for_the_year():
    # The same history as tests/wrap.test.ts: March Math, November Physics, two untagged.
    march = [
        focus(3, 2 + i // 2, 9 + i % 2, "m", "Integrals" if i < 6 else "Limits") for i in range(10)
    ]
    november = [focus(11, 10 + i // 4, 14 + i % 4, "p", "Optics") for i in range(12)]
    untagged = [focus(11, 12, 18), focus(11, 12, 19)]
    new_year_eve = int(datetime(2025, 12, 31, 9, tzinfo=UTC).timestamp() * 1000)
    last_year = Session(
        "focus", new_year_eve, new_year_eve + 25 * MIN, 25 * MIN, 25 * MIN, True, "m"
    )
    subjects = [
        Subject("m", "Math", int(datetime(2026, 1, 2, tzinfo=UTC).timestamp() * 1000)),
        Subject("p", "Physics", int(datetime(2025, 6, 1, tzinfo=UTC).timestamp() * 1000)),
    ]
    plans = [DayPlan("2026-11-10", [PlanItem("a", "p", None, 5)])]
    w = compute_wrap([*march, *november, *untagged, last_year], plans, subjects, 2026, NOW, UTC)
    assert w is not None
    assert (w["epochs"], w["activeDays"], w["daysElapsed"]) == (24, 8, 282)
    assert w["firstDay"] == "2026-03-02"
    assert [(r["subjectId"], r["epochs"]) for r in w["subjects"]] == [("p", 12), ("m", 10)]
    assert w["bigDay"] == {"day": "2026-11-12", "focusedMs": 6 * 25 * MIN}
    assert (w["longestStreak"], w["newSubjects"]) == (5, 1)
    assert (w["plans"]["planned"], w["plans"]["achieved"]) == (5, 4)
    assert w["growth"] == {"fromMonth": 2, "fromAverageMs": 50 * MIN, "toMonth": 10,
                           "toAverageMs": round(14 * 25 * MIN / 3)}  # fmt: skip


def test_plan_rows_fill_like_the_timer_screen():
    plan = DayPlan("2026-11-10", [PlanItem("x", "p", "Optics", 1), PlanItem("y", "p", None, 3)])
    done = plan_progress(plan, [focus(11, 10, h, "p", " optics ") for h in (9, 10)])
    # The topic row fills first, then the subject's row with no topic takes the rest.
    assert done == {"x": 1, "y": 1}


def test_personality_puts_the_strongest_habit_first():
    base = {"activeShare": 0.3, "averagePerActiveDayMs": 2 * 3_600_000, "earlyShare": 0.1,
            "lateShare": 0.1, "weekendShare": 0.2, "subjectCount": 2}  # fmt: skip
    assert choose_personality(base) == "focused"
    assert choose_personality({**base, "lateShare": 0.35, "subjectCount": 6}) == "nightOwl"
    assert choose_personality({**base, "activeShare": 0.8, "earlyShare": 0.9}) == "steady"


def test_report_text_and_the_command(capsys):
    sessions, subjects, plans = load_study(FIXTURES / "sample-backup.json")
    w = compute_wrap(
        sessions, plans, subjects, 2026, datetime(2026, 10, 24, 23, 59, tzinfo=UTC), UTC
    )
    text = render(w, subjects)
    assert "Epoch Wrapped 2026, so far" in text
    assert "Personality      The Steady One" in text
    assert "1. History" in text
    assert main([str(FIXTURES / "sample-backup.json"), "--year", "2025", "--utc"]) == 0
    assert "needs 20 completed epochs in 2025" in capsys.readouterr().out
