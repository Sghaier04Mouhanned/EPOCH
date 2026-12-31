import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../src/engine/pomodoro';
import { parseBackup, buildBackup } from '../src/storage/backup';
import { DEFAULT_SETTINGS } from '../src/engine/pomodoro';
import { byNearestExam, daysUntil, examRun, focusSince, pastExams, upcomingExams } from '../src/study/exams';
import { isSubject, type Subject } from '../src/study/subjects';

const MIN = 60_000;
const at = (month: number, day: number, h = 12) => new Date(2026, month - 1, day, h).getTime();
const NOW = at(12, 28, 11);

const subject = (id: string, createdAt: number, exam?: Subject['exam'], archived = false): Subject => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  colour: 0,
  archived,
  createdAt,
  ...(exam ? { exam } : {}),
});

const math = subject('math', 1, { day: '2027-01-14', setAt: at(12, 20, 18) });
const physics = subject('physics', 2, { day: '2027-01-02', setAt: at(12, 22) });
const history = subject('history', 3);

describe('exam dates', () => {
  it('counts calendar days, 0 on the day itself, across a year end', () => {
    expect(daysUntil('2026-12-28', NOW)).toBe(0);
    expect(daysUntil('2026-12-29', at(12, 28, 23))).toBe(1);
    expect(daysUntil('2027-01-14', NOW)).toBe(17);
  });

  it('lists exams on active subjects from today on, nearest first', () => {
    const past = subject('art', 4, { day: '2026-12-27', setAt: at(12, 1) });
    const shelved = subject('latin', 5, { day: '2027-01-05', setAt: at(12, 1) }, true);
    const list = upcomingExams([math, history, physics, past, shelved], NOW);
    expect(list.map((e) => [e.subject.id, e.daysLeft])).toEqual([
      ['physics', 5],
      ['math', 17],
    ]);
    expect(list[1]?.since).toBe(new Date(2026, 11, 20).getTime());
  });

  it("counts a subject's focus time from the day the date was set", () => {
    const focus = (startedAt: number, subjectId?: string, completed = true): SessionRecord => ({
      phase: 'focus',
      startedAt,
      endedAt: startedAt + 25 * MIN,
      plannedMs: 25 * MIN,
      actualMs: 25 * MIN,
      completed,
      subjectId,
    });
    const sessions = [
      focus(at(12, 19), 'math'),
      focus(at(12, 20, 9), 'math'),
      focus(at(12, 22), 'math', false),
      focus(at(12, 23), 'physics'),
      focus(at(12, 24)),
    ];
    expect(focusSince(sessions, 'math', new Date(2026, 11, 20).getTime())).toBe(50 * MIN);
  });

  describe('the run-up', () => {
    const focus = (startedAt: number, subjectId = 'math', minutes = 25): SessionRecord => ({
      phase: 'focus',
      startedAt,
      endedAt: startedAt + minutes * MIN,
      plannedMs: 25 * MIN,
      actualMs: minutes * MIN,
      completed: true,
      subjectId,
    });
    const [examOfMath] = upcomingExams([math], NOW);

    it('has a bar a day from the date being set to the day before the exam', () => {
      const run = examRun([focus(at(12, 19)), focus(at(12, 20, 9)), focus(at(12, 22)), focus(at(12, 22, 15)), focus(at(12, 23), 'physics'), focus(at(12, 28, 9))], examOfMath!, NOW);
      expect(run.daysPerBar).toBe(1);
      expect(run.bars).toHaveLength(25); // Dec 20 to Jan 13
      expect(run.bars.slice(0, 9).map((b) => b.focusedMs / MIN)).toEqual([25, 0, 50, 0, 0, 0, 0, 0, 25]);
      expect(run.bars.findIndex((b) => b.ahead)).toBe(9); // today isn't ahead
      expect([run.studiedDays, run.daysSoFar]).toEqual([3, 9]);
    });

    it('goes by weeks when the exam is far off', () => {
      const [far] = upcomingExams([subject('math', 1, { day: '2027-05-01', setAt: at(12, 20) })], NOW);
      const run = examRun([focus(at(12, 20)), focus(at(12, 26)), focus(at(12, 27))], far!, NOW);
      expect(run.daysPerBar).toBe(7);
      expect(run.bars).toHaveLength(19); // 132 days
      expect(run.bars.slice(0, 3)).toEqual([
        { focusedMs: 50 * MIN, ahead: false },
        { focusedMs: 25 * MIN, ahead: false },
        { focusedMs: 0, ahead: true },
      ]);
      const [distant] = upcomingExams([subject('math', 1, { day: '2099-12-31', setAt: at(12, 20) })], NOW);
      expect(examRun([], distant!, NOW).bars.length).toBeLessThanOrEqual(56);
    });

    it('is empty when the exam is on the day its date was set', () => {
      const [now] = upcomingExams([subject('math', 1, { day: '2026-12-28', setAt: NOW })], NOW);
      expect(examRun([focus(at(12, 28, 9))], now!, NOW)).toMatchObject({ bars: [], studiedDays: 1 });
    });
  });

  it('clears dates whose day has passed, archived subjects too', () => {
    const past = subject('art', 4, { day: '2026-12-27', setAt: at(12, 1) }, true);
    expect(pastExams([math, past, history], NOW)).toEqual([subject('art', 4, undefined, true)]);
  });

  it('puts the nearest exams first and leaves the rest in order', () => {
    expect(byNearestExam([history, math, subject('art', 4), physics], NOW).map((s) => s.id)).toEqual(['physics', 'math', 'history', 'art']);
  });

  it('accepts a subject with an exam, and rejects a malformed one', () => {
    expect(isSubject(math)).toBe(true);
    expect(isSubject({ ...math, exam: { day: '14 Jan', setAt: 1 } })).toBe(false);
    expect(isSubject({ ...math, exam: { day: '2027-01-14' } })).toBe(false);
  });

  it('keeps exam dates in a backup', () => {
    const parsed = parseBackup(JSON.stringify(buildBackup(DEFAULT_SETTINGS, [], [math, history], [], NOW)));
    expect(parsed).toMatchObject({ ok: true, subjects: [math, history] });
  });
});
