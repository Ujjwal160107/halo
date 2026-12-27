import type { Verdict } from "../shared/view";
import type { Lesson } from "./concept";

/** Matches the whole answer: "pata nahi chalega" (they won't find out) can be a correct one. */
const DONT_KNOW =
  /^\s*((mujhe|मुझे)\s+)?(pata\s+nahi|nahi\s+pata|no idea|(i )?don'?t know|idk|not sure|पता\s+नही[ं]?|नही[ं]?\s+पता)(\s+(yaar|bhai|hai|है|यार|भाई))*[\s.!?।]*$/iu;

export function latinDigits(text: string): string {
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

interface Said {
  value: number;
  unit?: string;
}

// Match the entire response. A number in prose may be an input or an intermediate result.
const COUNT = /^(?:(?:not sure,?\s+maybe|maybe|तो|शायद|toh)\s+)?(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\s*([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)*))?[.!?।]?$/iu;
// A spoken conclusion may follow reasoning.
const CONCLUSION = /^(.*)[,.।]\s*(?:so|therefore|तो|toh?)\s+(.+)$/isu;
const SUM = /^(\d+)\s*\+\s*(\d+)\s*=\s*(\d+)[.!?।]?$/u;

function countIn(text: string): Said | undefined {
  const count = COUNT.exec(text);
  return count ? { value: Number(count[1]!.replace(/,/g, "")), unit: count[2]?.toLowerCase() } : undefined;
}

function numericAnswer(answer: string): Said | undefined {
  const text = latinDigits(answer.trim());
  const count = countIn(text);
  if (count) return count;

  const conclusion = CONCLUSION.exec(text);
  if (conclusion) {
    const said = countIn(conclusion[2]!);
    // A different number before it may be the real answer, or one the learner is taking back.
    return isSum(`${conclusion[1]} = ${said?.value}`) || numbersIn(conclusion[1]!).every((n) => n === said?.value) ? said : undefined;
  }

  return isSum(text) ? { value: numbersIn(text)[2]! } : undefined;
}

function isSum(text: string): boolean {
  const sum = SUM.exec(text);
  return !!sum && Number(sum[1]) + Number(sum[2]) === Number(sum[3]);
}

/** Undefined means the answer needs a reader. */
export function gradeLocally(answer: string, { numeric }: Lesson): Verdict | undefined {
  if (DONT_KNOW.test(answer)) return "unsure";
  const said = numeric && numericAnswer(answer);
  if (!said || !Number.isSafeInteger(said.value)) return undefined;
  const { value, unit } = said;
  if (unit && !numeric.units.includes(unit)) {
    // Only the right amount settles it. Any other may be about one step, not the whole.
    return numeric.sameAs?.units.includes(unit) && value === numeric.sameAs.answer ? "correct" : undefined;
  }
  if (value === numeric.answer) return "correct";
  return numeric.close.includes(value) ? "partial" : "incorrect";
}
