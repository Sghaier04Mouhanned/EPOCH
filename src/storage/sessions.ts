// Session history in IndexedDB (see db.ts).
//
// Each session's id is derived from its content (start time + phase), so
// writing the same session twice is a no-op. That makes two open tabs, a
// catch-up after reopening, and re-importing a backup all safe to repeat.

import type { SessionRecord } from '../engine/pomodoro';
import { cleanTopic } from '../study/subjects';
import { isPhase } from './activeTimer';
import { epochDb } from './db';
import { isFiniteNumber, isRecord } from './kv';

export interface StoredSession extends SessionRecord {
  id: string;
}

export function sessionId(record: SessionRecord): string {
  return `${record.startedAt}-${record.phase}`;
}

export function toStored(record: SessionRecord): StoredSession {
  return { id: sessionId(record), ...record };
}

export function isSessionRecord(x: unknown): x is SessionRecord {
  return (
    isRecord(x) &&
    isPhase(x.phase) &&
    isFiniteNumber(x.startedAt) &&
    isFiniteNumber(x.endedAt) &&
    x.endedAt >= x.startedAt &&
    isFiniteNumber(x.plannedMs) &&
    x.plannedMs > 0 &&
    isFiniteNumber(x.actualMs) &&
    x.actualMs >= 0 &&
    typeof x.completed === 'boolean' &&
    (x.subjectId === undefined || (typeof x.subjectId === 'string' && x.subjectId.length > 0 && x.subjectId.length <= 64)) &&
    (x.topic === undefined || (typeof x.topic === 'string' && cleanTopic(x.topic) === x.topic)) &&
    (x.added === undefined || x.added === true)
  );
}

/** Only the fields a session has, so hand-edited or old files carry nothing extra into storage. */
export function pickSession(x: SessionRecord): SessionRecord {
  const { phase, startedAt, endedAt, plannedMs, actualMs, completed, subjectId, topic, added } = x;
  const record: SessionRecord = { phase, startedAt, endedAt, plannedMs, actualMs, completed };
  if (phase === 'focus' && subjectId) {
    record.subjectId = subjectId;
    if (topic) record.topic = topic;
  }
  if (phase === 'focus' && added) record.added = true;
  return record;
}

export interface SessionRepo {
  put(session: StoredSession): Promise<void>;
  putMany(sessions: StoredSession[]): Promise<void>;
  /** Sessions that started in [from, to), oldest first. */
  between(from: number, to: number): Promise<StoredSession[]>;
  all(): Promise<StoredSession[]>;
  /** Permanently delete one session. */
  remove(id: string): Promise<void>;
  /** Swap one session for another in one step (an added session whose start moved has a new id). */
  replace(id: string, session: StoredSession): Promise<void>;
  /** Permanently delete every session. */
  clear(): Promise<void>;
}

export function openSessionRepo(name?: string): SessionRepo {
  const db = epochDb(name);

  return {
    async put(session) {
      await db.sessions.put(session);
    },
    async putMany(sessions) {
      await db.sessions.bulkPut(sessions);
    },
    between(from, to) {
      return db.sessions.where('startedAt').between(from, to, true, false).toArray();
    },
    all() {
      return db.sessions.orderBy('startedAt').toArray();
    },
    async remove(id) {
      await db.sessions.delete(id);
    },
    async replace(id, session) {
      await db.transaction('rw', db.sessions, async () => {
        if (id !== session.id) await db.sessions.delete(id);
        await db.sessions.put(session);
      });
    },
    async clear() {
      await db.sessions.clear();
    },
  };
}
