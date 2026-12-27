import type { Change } from "./agent-turn";
import type { Finding, Lesson, Line, Span } from "./concept";

/** A lesson a model wrote about an agent's work. Halo cannot check a fix for these. */
export interface Written {
  title: string;
  question: Line;
  facts: string[];
  explanation: Line;
  /** Shown at the end of the line. */
  note: string;
  /** The line the lesson points at, used to find it again after edits. */
  quote: string;
}

/** How many lines of code a lesson keeps on each side of the quoted one. */
export const AROUND = 15;

/** Undefined when the quoted line is not something the agent wrote: the lesson has nothing real to stand on. */
export function writtenFinding(change: Change, written: Written): Finding | undefined {
  const focus = find(change.source, written.quote, (line) => change.regions.some((r) => line >= r.from && line <= r.to));
  if (!focus) return undefined;
  const conceptId = `written:${written.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}`;
  return {
    id: [conceptId, change.file].join("|"),
    conceptId,
    file: change.file,
    focus,
    block: focus,
    snippet: change.source.split("\n").slice(Math.max(0, focus.line - 1 - AROUND), focus.line + AROUND).join("\n"),
    calls: [],
    terms: [...new Set([written.title, ...(written.quote.match(/[A-Za-z_$][\w$]{2,}/g) ?? [])])].slice(0, 20),
    detail: {},
    written,
  };
}

/** Follows the line after an edit. Undefined when it is gone. */
export function relocate(finding: Finding, source: string): Finding | undefined {
  const focus = find(source, finding.written!.quote);
  return focus && { ...finding, focus, block: focus };
}

export function writtenLesson({ focus, written }: Finding): Lesson {
  const { question, facts, explanation, note } = written!;
  return { question, facts, explanation, notes: [{ line: focus.line, text: note, strong: true }] };
}

function find(source: string, quote: string, allowed: (line: number) => boolean = () => true): Span | undefined {
  const wanted = quote.trim();
  if (wanted.length <= 4) return undefined;
  const lines = source.split("\n");
  const index = lines.findIndex((text, i) => text.trim() === wanted && allowed(i + 1));
  return index < 0 ? undefined : spanAt(lines, index);
}

export function spanAt(lines: readonly string[], index: number): Span {
  const text = lines[index]!;
  return { line: index + 1, column: text.length - text.trimStart().length, endLine: index + 1, endColumn: text.trimEnd().length };
}
