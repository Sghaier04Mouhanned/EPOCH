import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../src/engine/pomodoro';
import { dayKey, isDayPlan, itemFor, nextOpenItem, planProgress, topicSuggestions, type DayPlan } from '../src/study/plans';
import {
  cleanName,
  cleanTopic,
  colourOwners,
  distinctColours,
  isStudyTarget,
  isSubject,
  nameTaken,
  newSubject,
  nextColour,
  SUBJECT_COLOURS,
  topicKey,
  type Subject,
} from '../src/study/subjects';

const MIN = 60_000;
const at = (d: number, h = 10) => new Date(2026, 11, d, h).getTime();

const subject = (id: string, colour: number, archived = false): Subject => ({
  id,
  name: id.toUpperCase(),
  colour,
  archived,
  createdAt: 0,
});

function focus(subjectId: string | undefined, topic?: string, completed = true, d = 8): SessionRecord {
  const s: SessionRecord = { phase: 'focus', startedAt: at(d), endedAt: at(d) + 25 * MIN, plannedMs: 25 * MIN, actualMs: 25 * MIN, completed };
  if (subjectId) s.subjectId = subjectId;
  if (topic) s.topic = topic;
  return s;
}

describe('subjects', () => {
  it('cleans names and topics', () => {
    expect(cleanName('  Organic   Chemistry ')).toBe('Organic Chemistry');
    expect(cleanName('x'.repeat(60))).toHaveLength(40);
    expect(cleanTopic('   ')).toBeUndefined();
    expect(cleanTopic(' Chapter  3 ')).toBe('Chapter 3');
  });

  it('compares topics without case or extra spaces', () => {
    expect(topicKey(' Integrals ')).toBe(topicKey('integrals'));
    expect(topicKey(undefined)).toBe('');
  });

  it('gives a new subject a colour no active subject has, while any is left', () => {
    expect(nextColour([])).toBe(0);
    expect(nextColour([subject('a', 0), subject('b', 8)])).toBe(1);
    expect(nextColour([subject('a', 0), subject('b', 8, true)])).toBe(8);
    const eight = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => subject(`s${c}`, c));
    expect(nextColour(eight)).toBe(8);
    const made: Subject[] = [];
    for (let i = 0; i < SUBJECT_COLOURS; i++) made.push(newSubject(`s${i}`, made, i, `s${i}`));
    expect(new Set(made.map((m) => m.colour)).size).toBe(SUBJECT_COLOURS);
    const all = Array.from({ length: SUBJECT_COLOURS }, (_, c) => subject(`s${c}`, c));
    expect(nextColour([...all, subject('x', 0)])).toBe(8);
  });

  it('knows which colours other active subjects wear', () => {
    const owners = colourOwners([subject('a', 0), subject('b', 9), subject('c', 4, true)], 'a');
    expect([...owners.keys()]).toEqual([9]);
    expect(owners.get(9)?.id).toBe('b');
  });

  it('separates subjects sharing a colour, the oldest keeping it', () => {
    const older = { ...subject('a', 2), createdAt: 1 };
    const newer = { ...subject('b', 2), createdAt: 2 };
    const third = { ...subject('c', 0), createdAt: 3 };
    // b gives 2 up to the older a, can't take 0 (c wears it), and takes 8, the next in order.
    expect(distinctColours([newer, third, older])).toEqual([{ ...newer, colour: 8 }]);
    expect(distinctColours([older, third])).toEqual([]);
    // Archived subjects don't count, and past sixteen some must share.
    expect(distinctColours([older, { ...newer, archived: true }])).toEqual([]);
    const crowd = Array.from({ length: SUBJECT_COLOURS + 1 }, (_, c) => ({ ...subject(`s${c}`, c % SUBJECT_COLOURS), createdAt: c }));
    expect(distinctColours(crowd)).toEqual([]);
  });

  it('creates subjects and spots taken names', () => {
    const math = newSubject('  Math ', [], 5, 'id-1');
    expect(math).toEqual({ id: 'id-1', name: 'Math', colour: 0, archived: false, createdAt: 5 });
    expect(nameTaken('math', [math])).toBe(true);
    expect(nameTaken('math', [math], 'id-1')).toBe(false);
  });

  it('validates subjects and study targets', () => {
    expect(isSubject(subject('a', 3))).toBe(true);
    expect(isSubject({ ...subject('a', 3), colour: 15 })).toBe(true);
    expect(isSubject({ ...subject('a', 3), colour: SUBJECT_COLOURS })).toBe(false);
    expect(isSubject({ ...subject('a', 3), name: ' padded ' })).toBe(false);
    expect(isStudyTarget({ subjectId: 'a', topic: 'Integrals' })).toBe(true);
    expect(isStudyTarget({ subjectId: '' })).toBe(false);
  });
});

describe('plans', () => {
  it('keys days by local date', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
  });

  it('validates plans', () => {
    const ok: DayPlan = { day: '2026-12-08', items: [{ id: 'i', subjectId: 'm', epochs: 3 }] };
    expect(isDayPlan(ok)).toBe(true);
    expect(isDayPlan({ ...ok, items: [{ id: 'i', subjectId: 'm', epochs: 0 }] })).toBe(false);
    expect(isDayPlan({ ...ok, day: '8 Dec' })).toBe(false);
  });

  describe('planProgress', () => {
    const plan: DayPlan = {
      day: '2026-12-08',
      items: [
        { id: 'int', subjectId: 'm', topic: 'Integrals', epochs: 2 },
        { id: 'math', subjectId: 'm', epochs: 2 },
        { id: 'phy', subjectId: 'p', topic: 'Optics', epochs: 1 },
      ],
    };

    it('counts each completed epoch toward its subject and topic', () => {
      const p = planProgress(plan, [focus('m', 'integrals'), focus('m', 'Integrals'), focus('p', 'Optics')]);
      expect(p.done).toEqual({ int: 2, math: 0, phy: 1 });
      expect(p).toMatchObject({ planned: 5, achieved: 3, unplanned: 0 });
    });

    it('sends other topics of a subject to its item with no topic', () => {
      expect(planProgress(plan, [focus('m', 'Limits'), focus('m')]).done.math).toBe(2);
    });

    it('counts unmatched, untagged and stopped-early sessions correctly', () => {
      const p = planProgress(plan, [focus('p', 'Waves'), focus(undefined), focus('m', 'Integrals', false)]);
      expect(p).toMatchObject({ achieved: 0, unplanned: 2 });
    });

    it('lets an item go over its target but caps it in the achieved total', () => {
      const p = planProgress(plan, [focus('p', 'Optics'), focus('p', 'Optics'), focus('p', 'Optics')]);
      expect(p.done.phy).toBe(3);
      expect(p.achieved).toBe(1);
    });

    it('works with no plan', () => {
      expect(planProgress(undefined, [focus('m')])).toEqual({ done: {}, planned: 0, achieved: 0, unplanned: 1 });
    });
  });

  it('suggests topics used before, most recent first, without repeats', () => {
    const sessions = [focus('m', 'Limits', true, 1), focus('m', 'integrals', true, 3), focus('p', 'Optics')];
    const plans: DayPlan[] = [{ day: '2026-12-05', items: [{ id: 'x', subjectId: 'm', topic: 'Integrals', epochs: 1 }] }];
    expect(topicSuggestions('m', sessions, plans)).toEqual(['Integrals', 'Limits']);
  });
});

describe('choosing what to study next', () => {
  const plan: DayPlan = {
    day: '2026-12-16',
    items: [
      { id: 'a', subjectId: 'p', topic: 'Optics', epochs: 2 },
      { id: 'b', subjectId: 'm', epochs: 3 },
      { id: 'c', subjectId: 'h', epochs: 1 },
    ],
  };
  const progress = (done: Record<string, number>) => ({ done, planned: 6, achieved: 0, unplanned: 0 });

  it('finds the row being studied by subject and topic', () => {
    expect(itemFor(plan, { subjectId: 'p', topic: ' optics ' })?.id).toBe('a');
    expect(itemFor(plan, { subjectId: 'p' })).toBeUndefined();
    expect(itemFor(plan, undefined)).toBeUndefined();
  });

  it('suggests the first unfinished row, other than the current one', () => {
    expect(nextOpenItem(plan, progress({ a: 2, b: 1 }))?.id).toBe('b');
    expect(nextOpenItem(plan, progress({ a: 2, b: 1 }), plan.items[1])?.id).toBe('c');
    expect(nextOpenItem(plan, progress({ a: 2, b: 3, c: 1 }))).toBeUndefined();
    expect(nextOpenItem(undefined, progress({}))).toBeUndefined();
  });
});
