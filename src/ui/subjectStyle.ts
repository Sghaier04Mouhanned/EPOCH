import type { CSSProperties } from 'react';
import type { Subject } from '../study/subjects';

/** Sets --subject for an element, from the subject palette (--subject-0 to --subject-15). */
export function subjectStyle(subject: Pick<Subject, 'colour'> | undefined): CSSProperties | undefined {
  return subject ? ({ '--subject': `var(--subject-${subject.colour})` } as CSSProperties) : undefined;
}

/** The name to show for a session's or plan's subject: it may have none, or one this browser no longer has. */
export function subjectName(subjects: Map<string, Subject>, id: string | undefined): string {
  return id ? (subjects.get(id)?.name ?? 'Unknown subject') : 'No subject';
}

/** "Math · Integrals", "Math", or the fallback when there is no subject. */
export function studyLabel(subject: Subject | undefined, topic: string | undefined, fallback = 'No subject'): string {
  if (!subject) return fallback;
  return topic ? `${subject.name} · ${topic}` : subject.name;
}
