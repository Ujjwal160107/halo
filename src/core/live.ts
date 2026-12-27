import type { Language } from "../shared/view";
import type { Finding, Lesson, Line } from "./concept";
import { numbersIn, onlyKnownNumbers } from "./grade";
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

const DEVANAGARI = /\p{Script=Devanagari}/u;
/** Halo says तुम. "अपने आप" means "by itself", which is fine. */
const FORMAL = /(?<!अपने )(?<![\p{L}\p{M}])आप(?:के|का|की|को|ने|से|में)?(?![\p{L}\p{M}])/u;

export const soundsRight = (text: string, language: Language): boolean =>
  language === "english" ? !DEVANAGARI.test(text) : DEVANAGARI.test(text) && !FORMAL.test(text);

/** A model counts lines from the start of the function it was given, not of the file. */
export const namesALine = (text: string): boolean => /(?:\bline|लाइन)\s*(?:no\.?|number|नंबर)?\s*\d/iu.test(text);

/** The rules a draft breaks that code can see. Undefined when it is worth asking a second model. */
export function flawIn(draft: Record<"question" | "explanation", string>, lesson: Lesson, { snippet }: Finding, title: string, language: Language): string | undefined {
  const { question, explanation } = draft;
  const { numeric, picture } = lesson;
  if (!onlyKnownNumbers(`${question} ${explanation}`, [...lesson.facts, lesson.question.text, redact(snippet)])) return "a number from nowhere";
  if (namesALine(`${question} ${explanation}`)) return "a line number";
  if (question.split("?").length !== 2) return "not one question";
  // Up to ten can also be written as a word.
  const given = numbersIn(lesson.question.text).filter((n) => n > 10);
  const asked = numbersIn(question);
  if (!given.every((n) => asked.includes(n))) return "a missing amount";
  if (numeric && numeric.answer > 10 && asked.includes(numeric.answer) && !given.includes(numeric.answer)) return "the answer in the question";
  if (question.toLowerCase().includes(title.toLowerCase())) return "the concept named in the question";
  if (lesson.fix?.words.test(explanation)) return "its own fix";
  if (numeric && numeric.answer > 10 && !numbersIn(explanation).includes(numeric.answer)) return "no answer in the explanation";
  if (picture?.kind === "query" && !question.includes(picture.injected)) return "a different input from the picture";
  if (!soundsRight(question, language) || !soundsRight(explanation, language)) return "the wrong language";
  return undefined;
}
