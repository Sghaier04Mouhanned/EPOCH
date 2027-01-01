// Must be imported before Dexie so it picks up the in-memory IndexedDB.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../src/engine/pomodoro';
import { Dexie } from 'dexie';
import { inOneStep, openPlanRepo, openSubjectRepo } from '../src/storage/db';
import { openSessionRepo, toStored } from '../src/storage/sessions';

const T0 = 1_700_000_000_000;
const MIN = 60_000;
let dbCount = 0;
const freshRepo = () => openSessionRepo(`test-${++dbCount}`);

function focus(startedAt: number, completed = true): SessionRecord {
  return { phase: 'focus', startedAt, endedAt: startedAt + 25 * MIN, plannedMs: 25 * MIN, actualMs: 25 * MIN, completed };
}

describe('session repo', () => {
  it('stores the same session only once, however often it is written', async () => {
    const repo = freshRepo();
    await repo.put(toStored(focus(T0)));
    await repo.put(toStored(focus(T0)));
    await repo.putMany([toStored(focus(T0)), toStored(focus(T0 + 30 * MIN))]);
    expect(await repo.all()).toHaveLength(2);
  });

  it('returns sessions in a half-open time range, oldest first', async () => {
    const repo = freshRepo();
    const starts = [T0 + 60 * MIN, T0, T0 + 30 * MIN, T0 + 90 * MIN];
    await repo.putMany(starts.map((s) => toStored(focus(s))));
    const found = await repo.between(T0, T0 + 90 * MIN);
    expect(found.map((s) => s.startedAt)).toEqual([T0, T0 + 30 * MIN, T0 + 60 * MIN]);
  });

  it('clears every session', async () => {
    const repo = freshRepo();
    await repo.putMany([toStored(focus(T0)), toStored(focus(T0 + 30 * MIN))]);
    await repo.clear();
    expect(await repo.all()).toEqual([]);
  });

  it('deletes one session and leaves the rest', async () => {
    const repo = freshRepo();
    await repo.putMany([toStored(focus(T0)), toStored(focus(T0 + 30 * MIN))]);
    await repo.remove(toStored(focus(T0)).id);
    expect((await repo.all()).map((s) => s.startedAt)).toEqual([T0 + 30 * MIN]);
  });

  it('swaps a session for one with a new start, leaving no copy behind', async () => {
    const repo = freshRepo();
    const old = toStored(focus(T0));
    await repo.put(old);
    await repo.replace(old.id, toStored(focus(T0 + 5 * MIN)));
    expect((await repo.all()).map((s) => s.startedAt)).toEqual([T0 + 5 * MIN]);
  });

  it('lets a later write replace an earlier one for the same session', async () => {
    const repo = freshRepo();
    await repo.put(toStored(focus(T0, false)));
    await repo.put(toStored(focus(T0, true)));
    const [only] = await repo.all();
    expect(only?.completed).toBe(true);
  });
});

describe('database upgrade and the subject and plan stores', () => {
  it('keeps every session when a version 1 database is opened at version 2', async () => {
    const name = `upgrade-${++dbCount}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({ sessions: 'id, startedAt' });
    await v1.table('sessions').put(toStored(focus(T0)));
    v1.close();

    const repo = openSessionRepo(name);
    expect(await repo.all()).toEqual([toStored(focus(T0))]);
    expect(await openSubjectRepo(name).all()).toEqual([]);
  });

  it('stores subjects and plans; an empty plan removes the day', async () => {
    const name = `stores-${++dbCount}`;
    const subjects = openSubjectRepo(name);
    const plans = openPlanRepo(name);
    await subjects.put({ id: 'm', name: 'Math', colour: 0, archived: false, createdAt: 1 });
    await plans.putMany([
      { day: '2026-12-07', items: [{ id: 'a', subjectId: 'm', epochs: 2 }] },
      { day: '2026-12-08', items: [{ id: 'b', subjectId: 'm', epochs: 3 }] },
      { day: '2026-12-09', items: [{ id: 'c', subjectId: 'm', epochs: 1 }] },
    ]);
    expect((await subjects.all()).map((s) => s.name)).toEqual(['Math']);
    expect((await plans.between('2026-12-08', '2026-12-09')).map((p) => p.day)).toEqual(['2026-12-08', '2026-12-09']);
    await plans.put({ day: '2026-12-08', items: [] });
    expect(await plans.get('2026-12-08')).toBeUndefined();
  });

  it('writes to several stores as one step: all of it lands, or none', async () => {
    const name = `onestep-${++dbCount}`;
    const sessions = openSessionRepo(name);
    const subjects = openSubjectRepo(name);
    const math = { id: 'm', name: 'Math', colour: 0, archived: false, createdAt: 1 };

    await expect(
      inOneStep(async () => {
        await subjects.put(math);
        await sessions.putMany([toStored(focus(T0)), { ...focus(T0 + 30 * MIN), id: undefined as never }]);
      }, name),
    ).rejects.toThrow();
    expect([await subjects.all(), await sessions.all()]).toEqual([[], []]);

    const count = await inOneStep(async () => {
      await subjects.put(math);
      await sessions.put(toStored(focus(T0)));
      return (await sessions.all()).length;
    }, name);
    expect(count).toBe(1);
    expect(await subjects.all()).toEqual([math]);
  });
});
