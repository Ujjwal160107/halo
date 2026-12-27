import { numbersIn } from "./grade";

const DEVANAGARI = /\p{Script=Devanagari}/u;
const NOT_HINDI = /[^\p{Script=Devanagari}।]+/gu;
const NO_IN_HINDI = /(?<![\p{L}\p{M}])(?:नहीं|नही|मत|न|ना)(?![\p{L}\p{M}])/gu;
const NO_IN_ROMAN = /\b(?:nahi+n?|nai|mat|na)\b/giu;

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;
const wordsIn = (text: string) => count(text, /\S*[\p{L}\d]\S*/gu);

/** Whether Hindi in Roman letters says what the Devanagari says. The spelling of Hindi words is not checked. */
export function saysTheSame(roman: string, speech: string): boolean {
  if (DEVANAGARI.test(roman)) return false;
  if ([...numbersIn(roman)].sort().join() !== [...numbersIn(speech)].sort().join()) return false;
  if (count(roman, NO_IN_ROMAN) !== count(speech, NO_IN_HINDI)) return false;
  // Some Hindi words are written as one or as two, so the count may differ a little.
  if (Math.abs(wordsIn(roman) - wordsIn(speech)) > 1 + wordsIn(speech) * 0.1) return false;
  // English words, code and quoted input are already in Latin letters, so they must come back unchanged and in order.
  let from = 0;
  return (speech.match(NOT_HINDI) ?? []).every((run) => {
    const kept = run.replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, "").toLowerCase();
    const at = roman.toLowerCase().indexOf(kept, from);
    from = at + kept.length;
    return at >= 0;
  });
}
