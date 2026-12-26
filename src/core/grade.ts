import type { Verdict } from "../shared/view";
import type { Lesson } from "./concept";

/** Matches the whole answer: "pata nahi chalega" (they won't find out) can be a correct one. */
const DONT_KNOW =
  /^\s*((mujhe|मुझे)\s+)?(pata\s+nahi|nahi\s+pata|no idea|(i )?don'?t know|idk|not sure|पता\s+नही[ं]?|नही[ं]?\s+पता)(\s+(yaar|bhai|hai|है|यार|भाई))*[\s.!?।]*$/iu;

function latinDigits(text: string): string {
  return text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
}

export function numbersIn(text: string): number[] {
  return [...latinDigits(text).matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, "")));
}

/** Small numbers are everyday words ("one", "2 steps"); anything bigger needs a source. */
export function onlyKnownNumbers(text: string, sources: readonly string[]): boolean {
  const known = new Set(numbersIn(sources.join(" ")));
  return numbersIn(text).every((n) => n <= 10 || known.has(n));
}

// Match the entire response. A number in prose may be an input or an intermediate result.
const COUNT = /^(?:(?:not sure,?\s+maybe|maybe|तो|शायद|toh)\s+)?(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\s+([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)*))?[.!?।]?$/iu;
// A spoken conclusion may follow reasoning, but the earlier numbers are not the answer.
const CONCLUSION = /[,.।]\s*(?:so|therefore|तो|toh?)\s+(\d+)[.!?।]?$/iu;
const SUM = /^(\d+)\s*\+\s*(\d+)\s*=\s*(\d+)[.!?।]?$/u;

function numericAnswer(answer: string, units: readonly string[]): number | undefined {
  const text = latinDigits(answer.trim());
  const count = COUNT.exec(text);
  if (count) {
    const unit = count[2]?.toLowerCase();
    if (unit && !units.includes(unit)) return undefined;
    return Number(count[1]!.replace(/,/g, ""));
  }

  const conclusion = CONCLUSION.exec(text);
  if (conclusion) return Number(conclusion[1]);

  const sum = SUM.exec(text);
  if (sum && Number(sum[1]) + Number(sum[2]) === Number(sum[3])) return Number(sum[3]);
  return undefined;
}

/** Undefined means the answer needs a reader. */
export function gradeLocally(answer: string, lesson: Lesson): Verdict | undefined {
  if (DONT_KNOW.test(answer)) return "unsure";
  if (!lesson.numeric) return undefined;
  const value = numericAnswer(answer, lesson.numeric.units);
  if (value === undefined || !Number.isSafeInteger(value)) return undefined;
  if (value === lesson.numeric.answer) return "correct";
  return lesson.numeric.close.includes(value) ? "partial" : "incorrect";
}
