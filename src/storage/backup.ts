// JSON backup format. History lives in one browser only, so export/import is
// how it moves between devices or survives clearing site data. The Python
// tools in tools/ read the same format.
//
//   v1  settings, sessions
//   v2  + subjects, plans; focus sessions may carry subjectId and topic,
//       and `added: true` when added by hand (older readers drop the mark);
//       subjects may carry an exam { day, setAt }
//
// Files of either version import; exports are always the latest version.

import type { Settings } from '../engine/pomodoro';
import { isDayPlan, type DayPlan } from '../study/plans';
import { isSubject, type Subject } from '../study/subjects';
import { isRecord } from './kv';
import { isSessionRecord, pickSession, toStored, type SessionRepo, type StoredSession } from './sessions';
import { sanitizeSettings } from './settings';

export const BACKUP_VERSION = 2;

export interface Backup {
  app: 'epoch';
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  settings: Settings;
  sessions: StoredSession[];
  subjects: Subject[];
  plans: DayPlan[];
}

export type ParsedBackup =
  | {
      ok: true;
      settings: Settings;
      sessions: StoredSession[];
      subjects: Subject[];
      plans: DayPlan[];
      /** Entries that could not be read (sessions, subjects or plans) and were left out. */
      skipped: number;
    }
  | { ok: false; error: string };

export function buildBackup(
  settings: Settings,
  sessions: StoredSession[],
  subjects: Subject[],
  plans: DayPlan[],
  now: number,
): Backup {
  return {
    app: 'epoch',
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    settings,
    sessions,
    subjects,
    plans,
  };
}

/**
 * Validate an imported file. Unreadable entries are skipped and counted
 * rather than failing the whole import; session ids are recomputed, so a
 * hand-edited file can't create duplicates. A subject a session or plan names
 * but the file does not contain is dropped from it (the session is kept,
 * without a subject).
 */
export function parseBackup(text: string): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  if (!isRecord(data) || data.app !== 'epoch') {
    return { ok: false, error: 'This is not an Epoch backup.' };
  }
  if (data.version !== 1 && data.version !== 2) {
    return { ok: false, error: `Unsupported backup version: ${String(data.version)}.` };
  }
  if (!Array.isArray(data.sessions)) {
    return { ok: false, error: 'The backup has no session list.' };
  }

  let skipped = 0;
  const keep = <T>(list: unknown, check: (x: unknown) => x is T): T[] => {
    if (!Array.isArray(list)) return [];
    const valid = list.filter(check);
    skipped += list.length - valid.length;
    return valid;
  };

  const subjects = data.version === 2 ? keep(data.subjects, isSubject) : [];
  const known = new Set(subjects.map((s) => s.id));

  const sessions = keep(data.sessions, isSessionRecord).map((s) => {
    const record = pickSession(s);
    if (record.subjectId && !known.has(record.subjectId)) {
      delete record.subjectId;
      delete record.topic;
    }
    return toStored(record);
  });

  const plans = (data.version === 2 ? keep(data.plans, isDayPlan) : [])
    .map((p) => ({ day: p.day, items: p.items.filter((i) => known.has(i.subjectId)) }))
    .filter((p) => p.items.length > 0);

  return { ok: true, settings: sanitizeSettings(data.settings), sessions, subjects, plans, skipped };
}

/**
 * Add a parsed backup's sessions to the repo. Sessions already there (same
 * id) are rewritten, not doubled; the counts say which were new.
 */
export async function importSessions(
  repo: SessionRepo,
  sessions: StoredSession[],
): Promise<{ added: number; alreadyHere: number }> {
  const existing = new Set((await repo.all()).map((s) => s.id));
  const added = sessions.filter((s) => !existing.has(s.id)).length;
  await repo.putMany(sessions);
  return { added, alreadyHere: sessions.length - added };
}
