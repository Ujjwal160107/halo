import { CONCEPT_STEPS, type ConceptStatus } from "../shared/view";

interface ConceptProgress {
  status: ConceptStatus;
  /** When this status was reached. */
  at: string;
  title: string;
  /** The last recall, and its place in the schedule in recall.ts. Missing until the first one. */
  recall?: { at: string; step: number };
}

/** Concept names and dates only. No code, file names or answers are ever stored. */
export type Progress = Record<string, ConceptProgress>;

/** Status only moves forward: a wrong answer later does not erase what was shown before. */
export function advance(progress: Progress, conceptId: string, title: string, status: ConceptStatus, now: Date): Progress {
  const current = progress[conceptId];
  if (current && CONCEPT_STEPS.indexOf(current.status) >= CONCEPT_STEPS.indexOf(status)) return progress;
  return { ...progress, [conceptId]: { ...current, status, title, at: now.toISOString() } };
}
