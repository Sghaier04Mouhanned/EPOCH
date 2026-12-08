// Subjects (Math, Physics) and topics within them (Integrals). A subject is
// saved, with one of eight colours; a topic is free text, written fresh on
// each plan row or choice, and matched case- and space-insensitively.

import type { StudyTarget } from '../engine/pomodoro';
import { isFiniteNumber, isRecord } from '../storage/kv';

export interface Subject {
  id: string;
  name: string;
  /** Index into the subject palette (--subject-0 to --subject-7). */
  colour: number;
  /** Hidden from pickers but kept, so old sessions still show their subject. */
  archived: boolean;
  createdAt: number;
}

export const SUBJECT_COLOURS = 8;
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

/** The least-used colour among active subjects, lowest index first, so new subjects stay distinct. */
export function nextColour(subjects: Subject[]): number {
  const uses = new Array<number>(SUBJECT_COLOURS).fill(0);
  for (const s of subjects) if (!s.archived) uses[s.colour] = (uses[s.colour] ?? 0) + 1;
  return uses.indexOf(Math.min(...uses));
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
    isFiniteNumber(x.createdAt)
  );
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
