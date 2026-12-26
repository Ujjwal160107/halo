import type { ConceptStatus } from "../shared/view";

/** Concept names only. No code, file names or answers are ever stored. */
export type Progress = Record<string, { status: ConceptStatus; at: string; title: string }>;

const ORDER: ConceptStatus[] = ["met", "understood", "practised"];

/** Status only moves forward: a wrong answer later does not erase what was shown before. */
export function advance(progress: Progress, conceptId: string, title: string, status: ConceptStatus, now: Date): Progress {
  const current = progress[conceptId];
  if (current && ORDER.indexOf(current.status) >= ORDER.indexOf(status)) return progress;
  return { ...progress, [conceptId]: { status, title, at: now.toISOString() } };
}
