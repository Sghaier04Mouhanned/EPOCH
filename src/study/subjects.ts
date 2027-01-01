// Subjects (Math, Physics) and topics within them (Integrals). A subject is
// saved, with one of sixteen colours; a topic is free text, written fresh on
// each plan row or choice, and matched case- and space-insensitively.

import type { StudyTarget } from '../engine/pomodoro';
import { isFiniteNumber, isRecord } from '../storage/kv';

export interface Subject {
  id: string;
  name: string;
  /** Index into the subject palette (--subject-0 to --subject-15). */
  colour: number;
  /** Hidden from pickers but kept, so old sessions still show their subject. */
  archived: boolean;
  createdAt: number;
  /** An exam on this subject, if one is set (see exams.ts). */
  exam?: Exam;
}

export interface Exam {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  /** When the date was first set: focus time toward the exam counts from that day. */
  setAt: number;
}

/** Sixteen, so active subjects never need to share one. An index is saved with its subject, so it keeps its colour family for good. */
export const SUBJECT_COLOURS = 16;
/** The order new subjects get them in: the easiest to tell apart first, the quiet ones last. */
const COLOUR_ORDER = [0, 8, 1, 10, 3, 2, 4, 5, 11, 9, 12, 13, 15, 7, 14, 6];
export const MAX_NAME = 40;
export const MAX_TOPIC = 80;

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** A subject name as stored: single spaces, trimmed, at most MAX_NAME characters. */
export function cleanName(name: string): string {
  return squash(name).slice(0, MAX_NAME).trim();
}

/** A topic as stored, or undefined when it is empty. */
export function cleanTopic(topic: string | undefined): string | undefined {
  const t = squash(topic ?? '').slice(0, MAX_TOPIC).trim();
  return t || undefined;
}

/** The form topics are compared in: "Integrals " and "integrals" are the same topic. */
export function topicKey(topic: string | undefined): string {
  return (cleanTopic(topic) ?? '').toLocaleLowerCase();
}

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The least-used colour among active subjects, in COLOUR_ORDER: a free one while any is left. */
export function nextColour(subjects: Subject[]): number {
  const uses = new Array<number>(SUBJECT_COLOURS).fill(0);
  for (const s of subjects) if (!s.archived) uses[s.colour] = (uses[s.colour] ?? 0) + 1;
  const least = Math.min(...uses);
  return COLOUR_ORDER.find((c) => uses[c] === least)!;
}

/** The active subject wearing each colour, leaving out `exceptId`: the colours it can't take. */
export function colourOwners(subjects: Subject[], exceptId?: string): Map<number, Subject> {
  return new Map(activeSubjects(subjects).filter((s) => s.id !== exceptId).map((s) => [s.colour, s]));
}

/**
 * Active subjects that share a colour with an older active subject, given
 * free colours: the oldest keeps its colour. Returns only the changed
 * subjects. Past sixteen active subjects some must share, and stay as they are.
 */
export function distinctColours(subjects: Subject[]): Subject[] {
  const active = activeSubjects(subjects);
  const taken = new Set<number>();
  const changed: Subject[] = [];
  active.forEach((s, i) => {
    if (!taken.has(s.colour)) {
      taken.add(s.colour);
      return;
    }
    // Skip colours a later subject already wears, so the fix never makes a new clash.
    const later = new Set(active.slice(i + 1).map((o) => o.colour));
    const free = COLOUR_ORDER.find((c) => !taken.has(c) && !later.has(c));
    if (free === undefined) return;
    taken.add(free);
    changed.push({ ...s, colour: free });
  });
  return changed;
}

export function newSubject(name: string, existing: Subject[], now: number, id = newId()): Subject {
  return { id, name: cleanName(name), colour: nextColour(existing), archived: false, createdAt: now };
}

/** A name already taken by another subject (archived ones included), compared like topics. */
export function nameTaken(name: string, subjects: Subject[], exceptId?: string): boolean {
  const key = cleanName(name).toLocaleLowerCase();
  return subjects.some((s) => s.id !== exceptId && s.name.toLocaleLowerCase() === key);
}

export function isSubject(x: unknown): x is Subject {
  return (
    isRecord(x) &&
    typeof x.id === 'string' &&
    x.id.length > 0 &&
    x.id.length <= 64 &&
    typeof x.name === 'string' &&
    cleanName(x.name) === x.name &&
    x.name.length > 0 &&
    Number.isInteger(x.colour) &&
    (x.colour as number) >= 0 &&
    (x.colour as number) < SUBJECT_COLOURS &&
    typeof x.archived === 'boolean' &&
    isFiniteNumber(x.createdAt) &&
    (x.exam === undefined || isExam(x.exam))
  );
}

function isExam(x: unknown): x is Exam {
  return isRecord(x) && typeof x.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.day) && isFiniteNumber(x.setAt);
}

export function isStudyTarget(x: unknown): x is StudyTarget {
  return (
    isRecord(x) &&
    typeof x.subjectId === 'string' &&
    x.subjectId.length > 0 &&
    x.subjectId.length <= 64 &&
    (x.topic === undefined || (typeof x.topic === 'string' && cleanTopic(x.topic) === x.topic))
  );
}

/** Subjects for pickers: active ones, in the order they were made. */
export function activeSubjects(subjects: Subject[]): Subject[] {
  return subjects.filter((s) => !s.archived).sort((a, b) => a.createdAt - b.createdAt);
}
