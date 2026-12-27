import { createHash } from "node:crypto";
import type { Finding } from "../core/concept";
import { basisOf, type Words } from "../core/live";
import { lessonFor } from "../core/registry";
import type { Language } from "../shared/view";
import type { LiveWriter } from "./live-writer";

/** Accepted words, kept so that a reload does not pay for them again. */
export interface SavedWords extends Words {
  /** The finding and the language. */
  id: string;
  /** Says what code they were written from, without storing it. */
  basis: string;
}

export interface WordStore {
  words(): SavedWords[];
  saveWords(words: SavedWords[]): void;
}

const MAX_SAVED = 60;

/** Has one lesson written at a time, and remembers the good ones. */
export class LiveLessons {
  private job?: { key: string; words: Promise<Words | undefined> };

  constructor(
    private readonly writer: Pick<LiveWriter, "write">,
    private readonly store: WordStore,
  ) {}

  saved(finding: Finding, language: Language): Words | undefined {
    const { id, basis } = keyOf(finding, language);
    const all = this.store.words();
    const found = all.find((words) => words.id === id);
    if (!found || found.basis === basis) return found;
    this.store.saveWords(all.filter((words) => words !== found));
    return undefined;
  }

  /** Asking again for the same code joins the work under way. Asking for anything else drops it. */
  write(finding: Finding, language: Language): Promise<Words | undefined> {
    const { id, basis } = keyOf(finding, language);
    const key = `${id}|${basis}`;
    if (this.job?.key === key) return this.job.words;
    const wanted = () => this.job === job;
    const job = { key, words: Promise.resolve<Words | undefined>(undefined) };
    this.job = job;
    job.words = this.writer.write(finding, language, wanted).then((words) => {
      if (!words || !wanted()) return undefined;
      this.store.saveWords([...this.store.words().filter((w) => w.id !== id), { ...words, id, basis }].slice(-MAX_SAVED));
      return words;
    });
    return job.words;
  }

  /** Nobody is waiting any more. */
  drop(): void {
    this.job = undefined;
  }
}

function keyOf(finding: Finding, language: Language) {
  const basis = createHash("sha256").update(basisOf(finding, lessonFor(finding, language))).digest("base64url").slice(0, 16);
  return { id: `${finding.id}|${language}`, basis };
}
