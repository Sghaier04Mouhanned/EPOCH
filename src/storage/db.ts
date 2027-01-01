// The one IndexedDB database (via Dexie) and its versions. Every version is
// declared here so all repos agree on the schema; Dexie upgrades an existing
// database in place, keeping its data.
//
//   v1  sessions   (id, startedAt)
//   v2  + subjects (id), plans (day)

import { Dexie, type EntityTable } from 'dexie';
import type { DayPlan } from '../study/plans';
import type { Subject } from '../study/subjects';
import type { StoredSession } from './sessions';

export type EpochDb = Dexie & {
  sessions: EntityTable<StoredSession, 'id'>;
  subjects: EntityTable<Subject, 'id'>;
  plans: EntityTable<DayPlan, 'day'>;
};

const open = new Map<string, EpochDb>();

export function epochDb(name = 'epoch'): EpochDb {
  let db = open.get(name);
  if (!db) {
    db = new Dexie(name) as EpochDb;
    db.version(1).stores({ sessions: 'id, startedAt' });
    db.version(2).stores({ subjects: 'id', plans: 'day' });
    open.set(name, db);
  }
  return db;
}

/** Run writes to several of the tables as one step: if any of it can't be saved, none of it is. */
export function inOneStep<T>(work: () => Promise<T>, name?: string): Promise<T> {
  const db = epochDb(name);
  return db.transaction('rw', [db.sessions, db.subjects, db.plans], work);
}

export interface SubjectRepo {
  all(): Promise<Subject[]>;
  put(subject: Subject): Promise<void>;
  putMany(subjects: Subject[]): Promise<void>;
}

export function openSubjectRepo(name?: string): SubjectRepo {
  const db = epochDb(name);
  return {
    all: () => db.subjects.toArray(),
    async put(subject) {
      await db.subjects.put(subject);
    },
    async putMany(subjects) {
      await db.subjects.bulkPut(subjects);
    },
  };
}

export interface PlanRepo {
  get(day: string): Promise<DayPlan | undefined>;
  /** Saves the plan; a plan with no items is removed instead. */
  put(plan: DayPlan): Promise<void>;
  putMany(plans: DayPlan[]): Promise<void>;
  /** Plans for days from `from` to `to` inclusive (YYYY-MM-DD), oldest first. */
  between(from: string, to: string): Promise<DayPlan[]>;
  all(): Promise<DayPlan[]>;
}

export function openPlanRepo(name?: string): PlanRepo {
  const db = epochDb(name);
  return {
    get: (day) => db.plans.get(day),
    async put(plan) {
      if (plan.items.length) await db.plans.put(plan);
      else await db.plans.delete(plan.day);
    },
    async putMany(plans) {
      await db.plans.bulkPut(plans);
    },
    between: (from, to) => db.plans.where('day').between(from, to, true, true).toArray(),
    all: () => db.plans.orderBy('day').toArray(),
  };
}
