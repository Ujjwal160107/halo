import type { Finding } from "./concept";
import { fingerprint } from "./fingerprint";
import { redact } from "./redact";
import { AROUND, spanAt, type Written } from "./written";

/** A waiting lesson as it is kept on this computer. It says where its code is, never what the code around the line says. */
export interface SavedLesson extends Pick<Finding, "id" | "conceptId" | "file" | "terms"> {
  written: Written;
  /** The snippet: how many lines it has, how many come before the quoted one, and what they add up to. */
  lines: number;
  above: number;
  print: string;
}

/** Undefined when the quoted line may hold a secret: the lesson cannot be found again without that line. */
export function keep({ id, conceptId, file, terms, snippet, written }: Finding): SavedLesson | undefined {
  const { quote } = written!;
  if (redact(quote) !== quote || !redact(snippet).includes(quote.trim())) return undefined;
  const lines = snippet.split("\n");
  const isQuote = (text: string | undefined) => text?.trim() === quote.trim();
  // Near the top of a file there are fewer lines above it.
  const above = isQuote(lines[AROUND]) ? AROUND : lines.findIndex(isQuote);
  return { id, conceptId, file, terms, written: written!, lines: lines.length, above, print: fingerprint(snippet) };
}

/** The lesson with its code as it is in the file now. Undefined when that code changed, or an older version saved it. */
export function rebuild({ lines, above, print, ...rest }: SavedLesson, source: string): Finding | undefined {
  const all = source.split("\n");
  for (let start = 0; print && start + lines <= all.length; start++) {
    if (all[start + above]!.trim() !== rest.written.quote.trim()) continue;
    const snippet = all.slice(start, start + lines).join("\n");
    if (fingerprint(snippet) !== print) continue;
    const focus = spanAt(all, start + above);
    return { ...rest, focus, block: focus, snippet, calls: [], detail: {} };
  }
  return undefined;
}
