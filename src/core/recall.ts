import type { Verdict } from "../shared/view";
import type { Progress } from "./progress";
import { hasSample } from "./recall-samples";

/** Days to wait at each step. A good recall moves up one step, a poor one goes back to the start. */
const WAIT_DAYS = [1, 3, 7, 21, 60];
/** Where a concept starts once it is understood. */
const FIRST_STEP = 1;
const DAY_MS = 86_400_000;

export function validStep(step: unknown): step is number {
  return typeof step === "number" && Number.isInteger(step) && step >= 0 && step < WAIT_DAYS.length;
}

export function dueAt({ at, recall }: Progress[string]): number {
  return Date.parse(recall?.at ?? at) + WAIT_DAYS[recall?.step ?? FIRST_STEP]! * DAY_MS;
}

/** The concept that has been due the longest, if any. */
export function dueRecall(progress: Progress, now: Date): string | undefined {
  return Object.entries(progress)
    .filter(([id, concept]) => concept.status !== "met" && hasSample(id) && dueAt(concept) <= now.getTime())
    .sort(([, a], [, b]) => dueAt(a) - dueAt(b))[0]?.[0];
}

export function nextStep(step: number, verdict: Verdict): number {
  if (verdict === "correct") return Math.min(step + 1, WAIT_DAYS.length - 1);
  // Without a key some answers cannot be graded. That says nothing about the learner.
  return verdict === "ungraded" ? step : 0;
}

/** Plans the next recall. The status is left alone: forgetting does not undo what was learned. */
export function recalled(progress: Progress, conceptId: string, verdict: Verdict, now: Date): Progress {
  const concept = progress[conceptId]!;
  const step = nextStep(concept.recall?.step ?? FIRST_STEP, verdict);
  return { ...progress, [conceptId]: { ...concept, recall: { at: now.toISOString(), step } } };
}
