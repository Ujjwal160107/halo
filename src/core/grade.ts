import type { Verdict } from "../shared/view";
import type { Lesson } from "./concept";

/** Matches the whole answer: "pata nahi chalega" (they won't find out) can be a correct one. */
const DONT_KNOW =
  /^\s*((mujhe|मुझे)\s+)?(pata\s+nahi|nahi\s+pata|no idea|(i )?don'?t know|idk|not sure|पता\s+नही[ं]?|नही[ं]?\s+पता)(\s+(yaar|bhai|hai|है|यार|भाई))*[\s.!?।]*$/iu;

export function numbersIn(text: string): number[] {
  const latin = text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  return [...latin.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, "")));
}

/** Small numbers are everyday words ("one", "2 steps"); anything bigger needs a source. */
export function onlyKnownNumbers(text: string, sources: readonly string[]): boolean {
  const known = new Set(numbersIn(sources.join(" ")));
  return numbersIn(text).every((n) => n <= 10 || known.has(n));
}

/**
 * Settles what code can settle. Undefined means the answer needs a reader.
 * The last number wins: people think aloud, as in "1, phir 100, toh 101".
 */
export function gradeLocally(answer: string, lesson: Lesson): Verdict | undefined {
  const last = lesson.numeric && numbersIn(answer).at(-1);
  // "Not sure, maybe 101" is still an answer.
  if (!lesson.numeric || last === undefined) return DONT_KNOW.test(answer) ? "unsure" : undefined;
  if (last === lesson.numeric.answer) return "correct";
  return lesson.numeric.close.includes(last) ? "partial" : "incorrect";
}
