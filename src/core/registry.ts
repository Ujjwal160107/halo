import { parseSource } from "./ast";
import type { Concept, Finding, FixResult, Lesson } from "./concept";
import { writtenLesson } from "./written";
import type { CallRow, Language } from "../shared/view";
import { nPlusOne } from "./concepts/n-plus-one";
import { sequentialRequests } from "./concepts/sequential-requests";
import { sqlInjection } from "./concepts/sql-injection";
import { swallowedError } from "./concepts/swallowed-error";
import { raceCondition } from "./concepts/race-condition";
import { missingIndex } from "./concepts/missing-index";
import { missingIdempotency } from "./concepts/missing-idempotency";

/** Adding a concept means adding it here, and nowhere else. */
export const CONCEPTS: readonly Concept[] = [nPlusOne, sqlInjection, swallowedError, sequentialRequests, raceCondition, missingIndex, missingIdempotency];

export function conceptById(id: string): Concept {
  const concept = CONCEPTS.find((c) => c.id === id);
  if (!concept) throw new Error(`Unknown concept: ${id}`);
  return concept;
}

export const titleOf = (finding: Finding): string => finding.written?.title ?? conceptById(finding.conceptId).title;

export const lessonFor = (finding: Finding, language: Language): Lesson =>
  finding.written ? writtenLesson(finding) : conceptById(finding.conceptId).lesson(finding, language);

/** Bundled output. Nobody writes lines this long, so there is nothing in it to learn from. */
const MINIFIED = /[^\n]{5000}/;

/** Undefined means the file does not parse, which is different from having nothing to teach. */
export function detect(source: string, fileName: string, schema?: string): Finding[] | undefined {
  if (MINIFIED.test(source)) return [];
  const file = parseSource(source, fileName);
  return file && CONCEPTS.flatMap((concept) => {
    const found = concept.detect(file, fileName, schema);
    return found
      .filter((f) => !f.quiet)
      .map((f) => {
        const quietBefore = found.filter((other) => other.quiet && other.scopeName === f.scopeName).length;
        return quietBefore > 0 ? { ...f, quietBefore } : f;
      });
  });
}

/** What the fixed code costs, or undefined when the concept has nothing to count. */
export function callsAfterFix(source: string, finding: Finding): CallRow[] | undefined {
  const file = parseSource(source, finding.file);
  return file && conceptById(finding.conceptId).callsAfterFix?.(file, finding);
}

/** Checks edited code against the finding the learner is working on. Other problems do not count. */
export function checkFix(source: string, finding: Finding, schema?: string): FixResult {
  const file = parseSource(source, finding.file);
  if (!file) return "syntax";
  const concept = conceptById(finding.conceptId);
  const remaining = concept.detect(file, finding.file, schema).filter((f) => f.scopeName === finding.scopeName);
  // Catches a rewrite that `detect` is too careful to report, such as `for` turned into `while`.
  const repeated = new Set(finding.calls.filter((c) => c.repeats).map((c) => c.label));
  const stillRepeats = concept.callsAfterFix?.(file, finding).some((c) => c.repeats && repeated.has(c.label));
  const quiet = remaining.filter((f) => f.quiet).length;
  // Renaming a list to capitals or adding a pause makes the problem quiet, not gone.
  if (remaining.length > quiet || quiet > (finding.quietBefore ?? 0) || stillRepeats) return "still-there";
  return concept.stillDoesTheJob(file, finding, schema) ? "fixed" : "removed";
}
