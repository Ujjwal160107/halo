import type { Language } from "../shared/view";
import { functionNamed, parseSource } from "./ast";
import type { Finding } from "./concept";
import { onlyKnownNumbers } from "./grade";
import { inventsAName, namesALine, soundsRight } from "./live";
import { redact } from "./redact";

const MAX_CODE = 6000;

/** One function before and after the learner's edit, safe to send. */
export interface Edit {
  before: string;
  after: string;
}

/** Undefined when nothing but spacing changed, or when the function cannot be compared as a whole. */
export function editOf(finding: Finding, source: string): Edit | undefined {
  const file = parseSource(source, finding.file);
  const now = file && finding.scopeName && functionNamed(file, finding.scopeName);
  if (!now) return undefined;
  const [before, after] = [redact(finding.snippet), redact(file.text(now))];
  if (before.replace(/\s/g, "") === after.replace(/\s/g, "") || Math.max(before.length, after.length) > MAX_CODE) return undefined;
  return { before, after };
}

/** Halo gives a hint only for a fix its own check did not accept, so none of these can be true. */
const SUCCESS =
  /\b(?:is|are|it'?s|that'?s|looks?|you(?:'ve| have)?)\s+(?:now\s+|all\s+)?(?:fixed|solved|correct|right|good|fine|safe|done)\b|\b(?:works?|passe[sd])\s+(?:now|well|fine|correctly)\b|\b(?:well done|perfect|great|good job|nice work)\b|(?:सही|ठीक|fix|solve|हल|safe)\s+(?:हो गय|कर दिय|कर लिय|है)|बढ़िया|शाबाश|बिल्कुल सही/iu;
const CODE = /```|=|[;{}]/;

/** The rules a hint breaks that code can see. `shown` is what Halo already tells the learner, so it gives nothing new away. */
export function flawInHint(hint: string, { before, after }: Edit, shown: readonly string[], facts: readonly string[], language: Language): string | undefined {
  if (SUCCESS.test(hint)) return "against the result";
  // Quoting the learner's own code is fine.
  const words = hint.replace(/`([^`]+)`/g, (quote, code) => (before.includes(code) || after.includes(code) ? "" : quote));
  if (CODE.test(words) || inventsAName(hint, [before, after, ...shown])) return "the solution";
  if (hint.split(/[.!?।](?=\s|$)/).filter((part) => part.trim()).length > 2) return "too long";
  if (!onlyKnownNumbers(hint, [before, after, ...shown, ...facts])) return "a number from nowhere";
  if (namesALine(hint)) return "a line number";
  if (!soundsRight(hint, language)) return "the wrong language";
  return undefined;
}
