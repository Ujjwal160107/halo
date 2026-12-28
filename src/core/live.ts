import type { Language } from "../shared/view";
import type { Concept, Finding, Lesson, Line } from "./concept";
import { latinDigits, numbersIn, onlyKnownNumbers } from "./grade";
import { redact } from "./redact";

/** The part of a known problem's lesson that a model writes. Facts, grading, pictures and notes are still computed. */
export interface Words {
  question: Line;
  explanation: Line;
}

/** Words on screen, and the lesson they were written for. */
export interface ShownWords extends Words {
  language: Language;
  snippet: string;
  facts: readonly string[];
}

/** What the words were written from. When this changes they may no longer be true. */
export const basisOf = ({ snippet }: Finding, { facts }: Lesson): string => [snippet, ...facts].join("\n");

/**
 * Keeps the question on screen while the learner edits. The explanation may describe a line that is gone,
 * so after an edit the computed one is used. Different facts need the computed question too.
 */
export function reworded(lesson: Lesson, { snippet }: Finding, language: Language, words: ShownWords | undefined): Lesson {
  if (!words || words.language !== language || words.facts.join("\n") !== lesson.facts.join("\n")) return lesson;
  return { ...lesson, question: words.question, explanation: words.snippet === snippet ? words.explanation : lesson.explanation };
}

/** What a model is given to write from. It never sees a fix that code says for it. */
export function sourceOf({ facts, explanation, fix }: Lesson): { facts: string[]; answer: string } {
  return fix ? { facts: facts.filter((fact) => !fix.words.test(fact)), answer: explanation.speech.replace(fix.speech, "").trim() } : { facts, answer: explanation.speech };
}

export const DEVANAGARI = /\p{Script=Devanagari}/u;
/** Halo says तुम. "अपने आप" means "by itself", which is fine. */
const FORMAL = /(?<!अपने )(?<![\p{L}\p{M}])आप(?:के|का|की|को|ने|से|में)?(?![\p{L}\p{M}])/u;

/** Technical words stay English in Hindi. Words like these mean a whole English sentence was copied in. */
const ENGLISH_SENTENCE = /(?<![.\w])(?:the|is|are|was|has|have|can|no|it|its|with|before|after|either|then|and|would|when|which|that|not)(?![.\w(])/;

/** Hindi a friend would use. Technical words in English are fine. */
export const everydayHindi = (text: string): boolean => DEVANAGARI.test(text) && !FORMAL.test(text);

export const soundsRight = (text: string, language: Language): boolean =>
  language === "english" ? !DEVANAGARI.test(text) : everydayHindi(text) && !ENGLISH_SENTENCE.test(text);

/** A model counts lines from the start of the function it was given, not of the file. */
export const namesALine = (text: string): boolean => /(?:\bline|लाइन)\s*(?:no\.?|number|नंबर)?\s*\d/iu.test(text);

/** Something written like code, such as a.b, camelCase, snake_case or call(). */
const CODE_NAME = /[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+|[a-z][a-z\d]*[A-Z][\w$]*|[A-Za-z]\w*_\w+|[A-Za-z_$][\w$]*(?=\()/g;

/** A model that names code nobody wrote is making something up. */
export const inventsAName = (text: string, sources: readonly string[]): boolean =>
  (text.match(CODE_NAME) ?? []).some((name) => !sources.some((source) => source.includes(name)));

const COUNT_WORDS = ["two|both|दो|दोनों", "three|तीन", "four|चार", "five|पाँच|पांच", "six|छह|छः", "seven|सात", "eight|आठ", "nine|नौ", "ten|दस"].map(
  (words) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${words})(?![\\p{L}\\p{M}])`, "iu"),
);

/** Counts from 2 to 10, as digits or words. "One" is left out: it is mostly an article. */
function smallCounts(text: string): string {
  const digits = numbersIn(text);
  return COUNT_WORDS.flatMap((word, i) => (digits.includes(i + 2) || word.test(text) ? [i + 2] : [])).join();
}

const HOW_MANY = /how many|कितन/iu;
/** "Will they know?" and "क्या उसे पता चलेगा?" can be answered with a guess. */
const OPEN = /\b(?:what|how|which|who|where)\b|क्या|कैसे|कौन|किस|कहाँ|कितन/iu;
const YES_OR_NO = /^क्या\s/u;
const WHY = /\bwhy\b|क्यों/iu;
const TROUBLE = /\b(?:wrong|problem|bug|issue|mistake|danger\w*|unsafe)\b|ग़?लत|दिक्कत|समस्या|गड़बड़/iu;

const sentencesIn = (text: string): string[] => text.split(/(?<=[.।!?])\s+/);
const AMOUNT = /\d|\b(?:hundred|thousand|dozen|half|quarter)\b|(?<![\p{L}\p{M}])(?:सौ|हज़ार|हजार|आध[ाेी]|डेढ़|ढाई)(?![\p{L}\p{M}])/iu;
const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{M}\d]+/gu));

/** Most of its words are in the question that follows it, so the learner would read the same thing twice. */
function repeats(sentence: string, question: string): boolean {
  const known = wordsOf(question);
  const words = [...wordsOf(sentence)];
  return words.filter((word) => known.has(word)).length >= words.length / 2;
}

/**
 * The part of a model's question that can stand before the built-in one: its scene, without amounts, questions or
 * anything the built-in question says itself. `roman` is the same text in Roman letters, and gets the same cut.
 */
export function sceneOf(question: string, builtInQuestion: string, roman?: string): { scene: string; roman?: string } {
  const sentences = sentencesIn(question);
  const keep = sentences.map((sentence, i) => i < sentences.length - 1 && !sentence.endsWith("?") && !AMOUNT.test(latinDigits(sentence)) && !repeats(sentence, builtInQuestion));
  const kept = (parts: string[]) => parts.filter((_, i) => keep[i]).join(" ");
  const inRoman = roman === undefined ? [] : sentencesIn(roman);
  return { scene: kept(sentences), roman: inRoman.length === sentences.length ? kept(inRoman) : undefined };
}

/** What a question must repeat for the grading and the picture to stay true. */
export function mustKeep({ question, numeric, picture }: Lesson): { exact: string[]; unit?: string } {
  // Up to ten can also be written as a word.
  const amounts = [...new Set(numbersIn(question.text))].filter((n) => n > 10).map(String);
  const unit = numeric && [...numeric.units].sort((x, y) => y.length - x.length).find((word) => question.text.includes(word));
  return { exact: [...amounts, ...(picture?.kind === "query" ? [picture.injected] : [])], unit };
}

const asksForUnit = (question: string, units: readonly string[]) =>
  HOW_MANY.test(question) && units.some((unit) => new RegExp(`(?<![\\p{L}\\p{M}])${unit}(?![\\p{L}\\p{M}])`, "iu").test(question));

/** The rules a draft breaks that code can see. Undefined when it is worth asking a second model. */
export function flawIn(
  draft: Record<"question" | "explanation", string>,
  lesson: Lesson,
  finding: Finding,
  { title, giveaway }: Pick<Concept, "title" | "giveaway">,
  language: Language,
): string | undefined {
  const { question, explanation } = draft;
  const { numeric, picture } = lesson;
  const both = `${question} ${explanation}`;
  const code = redact(finding.snippet);
  const reference = [...lesson.facts, lesson.question.text, lesson.explanation.text];
  if (!onlyKnownNumbers(both, [...lesson.facts, lesson.question.text, code])) return "a number from nowhere";
  if (namesALine(both)) return "a line number";
  if (inventsAName(both, [code, finding.file, ...reference])) return "a name that is not in the code";
  if (question.split("?").length !== 2 || !question.endsWith("?") || question.split(HOW_MANY).length > 2) return "not one question";
  // A dot inside a name does not end a sentence.
  const asking = question.split(/[.।!]\s+/).at(-1)!;
  if (WHY.test(question) || !OPEN.test(asking) || YES_OR_NO.test(asking)) return "a different kind of question";
  const given = numbersIn(lesson.question.text).filter((n) => n > 10);
  const asked = numbersIn(question);
  if (!given.every((n) => asked.includes(n))) return "a missing amount";
  // Three buyers instead of two would make the computed answer wrong.
  if (smallCounts(question) !== smallCounts(lesson.question.speech)) return "a different count";
  if (numeric && !asksForUnit(asking, numeric.units)) return "a different unit";
  if (numeric && numeric.answer > 10 && asked.includes(numeric.answer) && !given.includes(numeric.answer)) return "the answer in the question";
  if (question.toLowerCase().includes(title.toLowerCase())) return "the concept named in the question";
  if (giveaway.test(question) || TROUBLE.test(question)) return "a hint in the question";
  if (lesson.fix?.words.test(explanation)) return "its own fix";
  if (numeric && numeric.answer > 10 && !numbersIn(explanation).includes(numeric.answer)) return "no answer in the explanation";
  if (picture?.kind === "query" && !question.includes(picture.injected)) return "a different input from the picture";
  if (!soundsRight(question, language) || !soundsRight(explanation, language)) return "the wrong language";
  return undefined;
}
