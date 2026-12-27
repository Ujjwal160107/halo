import type { CallRow, ErrorPath, Language, Picture } from "../shared/view";
import type { Written } from "./written";
import type { Node, ParsedFile, Scope } from "./ast";

/** 1-based lines and 0-based columns, as the parser reports them. */
export interface Span {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface Finding {
  /** Stays the same when lines move, so a lesson survives edits elsewhere in the file. */
  id: string;
  conceptId: string;
  file: string;
  scopeName?: string;
  /** The expression to underline. */
  focus: Span;
  /** The lines the learner should read around it. */
  block: Span;
  /** Just the function under discussion. The only code that is ever sent to Sarvam. */
  snippet: string;
  calls: CallRow[];
  /** For a swallowed error: where it goes. */
  errorPath?: ErrorPath;
  /** Names a learner is likely to say out loud. */
  terms: string[];
  /** Concept-specific words used to build the lesson. */
  detail: Record<string, string>;
  /** The problem is there but probably on purpose, so Halo does not start a lesson. It still counts when checking a fix. */
  quiet?: boolean;
  /** How many quiet findings of this concept the function already had. A fix must not add one. */
  quietBefore?: number;
  /** Set when a model wrote the lesson, instead of one of the concepts in the registry. */
  written?: Written;
}

/** Text on screen, and how to say it. Hindi must be spoken from Devanagari to sound right. */
export interface Line {
  text: string;
  speech: string;
}

/** A line that is said just as it is written. */
export const same = (text: string): Line => ({ text, speech: text });

/** One line in every language. Hinglish is the Hindi line in Latin letters, so both are said from the same Devanagari. */
export const everyLanguage = ({ hinglish, ...rest }: Omit<Record<Language, Line>, "hinglish"> & { hinglish: string }): Record<Language, Line> => ({
  ...rest,
  hinglish: { text: hinglish, speech: rest.hindi.speech },
});

interface Amount {
  answer: number;
  units: readonly string[];
}

export interface Lesson {
  question: Line;
  /** Statements in English for grading and grounding. Computed for our own concepts, model-written otherwise. */
  facts: string[];
  /** Set when one number settles the question. `close` numbers show half the idea. */
  numeric?: Amount & {
    close: number[];
    /** The same answer in another unit, such as 20,000 ms for 20 seconds. */
    sameAs?: Amount;
  };
  explanation: Line;
  /**
   * How to fix it, for a lesson with no challenge to teach that. `explanation` ends with it.
   * Models put its steps in the wrong order and the check let them, so code says it. `words` give away a model that tried.
   */
  fix?: Line & { words: RegExp };
  picture?: Picture;
  /** Short end-of-line notes, shown only after the learner answers. */
  notes: { line: number; text: string; strong: boolean }[];
  /** Only for concepts whose fix Halo can check. */
  challenge?: { title: string; goal: string; fixed: string; stillThere: string; removed: string };
}

export type FixResult = "fixed" | "still-there" | "removed" | "syntax";

export interface Concept {
  id: string;
  title: string;
  /** The moment in the learner's app that a live question starts from. For the model that writes it. */
  scene: string;
  /** Words that hint at the answer. A question a model writes may not use them. */
  giveaway: RegExp;
  /** Everything present, quiet findings included. `schema` is the project's Prisma schema, when there is exactly one. */
  detect(file: ParsedFile, fileName: string, schema?: string): Finding[];
  lesson(finding: Finding, language: Language): Lesson;
  /** Called only once `detect` no longer reports the problem: did they solve it, or delete it? */
  stillDoesTheJob(file: ParsedFile, finding: Finding, schema?: string): boolean;
  /** For concepts with a "calls" picture: what the learner's own fix costs. */
  callsAfterFix?(file: ParsedFile, finding: Finding): CallRow[];
}

export function spanOf(node: Node): Span {
  const { start, end } = node.loc!;
  return { line: start.line, column: start.column, endLine: end.line, endColumn: end.column };
}

export function buildFinding(
  file: ParsedFile,
  fileName: string,
  scope: Scope,
  part: Pick<Finding, "conceptId" | "calls" | "errorPath" | "terms" | "detail" | "quiet"> & { key: string; focus: Node; block: Node },
): Finding {
  const { key, focus, block, ...rest } = part;
  // At the top level the scope is the whole file, so send only the block.
  const code = scope.node.type === "File" ? block : scope.node;
  return {
    ...rest,
    id: [rest.conceptId, fileName, scope.name ?? "", key].join("|"),
    file: fileName,
    scopeName: scope.name,
    focus: spanOf(focus),
    block: spanOf(block),
    snippet: file.text(code),
    terms: [...new Set([scope.name, ...rest.terms].filter((term): term is string => !!term))],
  };
}
