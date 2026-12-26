/** What a coding agent did between the learner's prompt and its final message. */
export interface AgentTurn {
  /** The agent's closing message. */
  message: string;
  changes: Change[];
}

export interface Change {
  file: string;
  source: string;
  /** The parts of the file the agent wrote, with a little around them. */
  regions: Region[];
}

/** 1-based and inclusive. */
export interface Region {
  from: number;
  to: number;
}

const CONTEXT = 3;

/**
 * Finds written text in the file as it is now. Matching line by line survives
 * formatters and later edits, which shift or break up the original text.
 */
export function regionsOf(source: string, written: readonly string[]): Region[] {
  // Lines like `});` are everywhere, so they prove nothing.
  const lines = new Set(written.flatMap((text) => text.split("\n")).map((l) => l.trim()).filter((l) => l.length > 4));
  const all = source.split("\n");
  const regions: Region[] = [];
  all.forEach((text, i) => {
    if (!lines.has(text.trim())) return;
    const from = Math.max(1, i + 1 - CONTEXT);
    const to = Math.min(all.length, i + 1 + CONTEXT);
    const last = regions.at(-1);
    if (last && from <= last.to + 1) last.to = to;
    else regions.push({ from, to });
  });
  return regions;
}

export function textOf({ source, regions }: Change): string {
  const lines = source.split("\n");
  return regions.map((r) => lines.slice(r.from - 1, r.to).join("\n")).join("\n...\n");
}
