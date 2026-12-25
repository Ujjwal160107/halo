import type { CallRow, Language, Picture } from "../shared/view";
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
  /** Names a learner is likely to say out loud. */
  terms: string[];
  /** Concept-specific words used to build the lesson. */
  detail: Record<string, string>;
}

/** Text on screen, and how to say it. Hindi must be spoken from Devanagari to sound right. */
export interface Line {
  text: string;
  speech: string;
}

export interface Lesson {
  question: Line;
  /** True statements, in English, for grading and grounding. Nothing here may be a guess. */
  facts: string[];
  /** Set when one number settles the question. `close` numbers show half the idea. */
  numeric?: { answer: number; close: number[] };
  explanation: Line;
  picture?: Picture;
  /** Short end-of-line notes, shown only after the learner answers. */
  notes: { line: number; text: string; strong: boolean }[];
  challenge: { title: string; goal: string; fixed: string; stillThere: string; removed: string };
}

export type FixResult = "fixed" | "still-there" | "removed" | "syntax";

export interface Concept {
  id: string;
  title: string;
  detect(file: ParsedFile, fileName: string): Finding[];
  lesson(finding: Finding, language: Language): Lesson;
  /** Called only once `detect` no longer reports the problem: did they solve it, or delete it? */
  stillDoesTheJob(file: ParsedFile, finding: Finding): boolean;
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
  part: Pick<Finding, "conceptId" | "calls" | "terms" | "detail"> & { key: string; focus: Node; block: Node },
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
