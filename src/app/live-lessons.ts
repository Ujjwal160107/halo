import type { Finding } from "../core/concept";
import { fingerprint } from "../core/fingerprint";
import { basisOf, type Words } from "../core/live";
import { lessonFor } from "../core/registry";
import type { Language, SarvamFailure } from "../shared/view";
import type { LiveWriter } from "./live-writer";
import { failureOf } from "./mentor";
import { within } from "./time-limit";

/** Accepted words, kept so that a reload does not pay for them again. */
export interface SavedWords extends Words {
  /** Stands for the finding and the language. A finding's own id can contain SQL text. */
  id: string;
  /** Says what code they were written from, without storing it. */
  basis: string;
}

export interface WordStore {
  words(): SavedWords[];
  saveWords(words: SavedWords[]): void;
}

/** What decides whether Halo may write without being asked. */
export interface Conditions {
  language: Language;
  hasKey: boolean;
  /** Whether the learner trusts this workspace. Until then no code is sent on Halo's own initiative. */
  trusted: boolean;
  /** Whether the learner can see the panel. Nothing is written for a lesson nobody is looking at. */
  visible: boolean;
}

/** No `words` means the built-in ones. */
export interface Prepared {
  words?: Words;
  failure?: SarvamFailure;
}

/** `ready` when there is nothing to wait for. With neither, writing starts when the panel opens. */
export interface Preparation {
  ready?: Prepared;
  later?: Promise<Prepared>;
}

const MAX_SAVED = 60;

/** How long a learner waits before the built-in question takes over. Live lessons took 0.3 to 1.7 seconds. */
const LIMIT_MS = 4000;

/** How long to leave Sarvam alone after a failure that can pass, such as being offline. */
const RETRY_MS = 60_000;

/** Gets the words for one lesson at a time, and never pays twice for the same code. */
export class LiveLessons {
  private job?: { key: string; done: Promise<Prepared> };
  /** When the learner stops waiting for each lesson. Moving its lines or changing them back does not start again. */
  private readonly deadlines = new Map<string, number>();
  /** Lessons not to write again until the given time. */
  private readonly resting = new Map<string, { until: number; failure?: SarvamFailure }>();

  constructor(
    private readonly writer: Pick<LiveWriter, "write">,
    private readonly store: WordStore,
  ) {
    // Older versions used the finding's own id.
    const words = store.words();
    if (words.some(({ id }) => id.includes("|"))) store.saveWords(words.filter(({ id }) => !id.includes("|")));
  }

  saved(finding: Finding, language: Language): Words | undefined {
    const { id, basis } = keyOf(finding, language);
    const all = this.store.words();
    const found = all.find((words) => words.id === id);
    if (!found || found.basis === basis) return found;
    this.store.saveWords(all.filter((words) => words !== found));
    return undefined;
  }

  /** Words for the lesson the learner is waiting for. */
  prepare(finding: Finding, conditions: Conditions): Preparation {
    const { language, hasKey, trusted, visible } = conditions;
    const { key } = keyOf(finding, language);
    const words = this.saved(finding, language);
    if (words || !hasKey || !trusted) return { ready: { words } };
    const rest = this.restOf(key);
    if (rest) return { ready: { failure: rest.failure } };
    return visible ? { later: this.inTime(key, this.write(finding, language)) } : {};
  }

  /** Writes the lesson after this one, so it opens at once. Undefined when none is wanted. */
  ahead(next: Finding | undefined, { language, hasKey, trusted, visible }: Conditions): void {
    if (!next || next.written) return this.drop();
    const { key } = keyOf(next, language);
    if (this.job?.key === key) return;
    if (hasKey && trusted && visible && !this.restOf(key) && !this.saved(next, language)) void this.write(next, language);
    else this.drop();
  }

  /** Nobody is waiting any more. */
  drop(): void {
    this.job = undefined;
    this.deadlines.clear();
  }

  /** The learner changed the key or a setting, so a failure may be over. A refusal is not. */
  retry(): void {
    for (const [key, { until }] of this.resting) if (until !== Infinity) this.resting.delete(key);
  }

  /** Asking again for the same code joins the work under way. Asking for anything else drops it. Never rejects. */
  private write(finding: Finding, language: Language): Promise<Prepared> {
    const { id, basis, key } = keyOf(finding, language);
    if (this.job?.key === key) return this.job.done;
    const wanted = () => this.job === job;
    const job = { key, done: Promise.resolve<Prepared>({}) };
    this.job = job;
    const finish = (words: Words | undefined, failure?: SarvamFailure): Prepared => {
      if (!wanted()) return {};
      this.job = undefined;
      if (words) this.store.saveWords([...this.store.words().filter((w) => w.id !== id), { ...words, id, basis }].slice(-MAX_SAVED));
      // A refusal, or a request Sarvam cannot use, would only be paid for again.
      else this.resting.set(key, { until: failure && failure !== "rejected" ? Date.now() + RETRY_MS : Infinity, failure });
      return { words, failure };
    };
    job.done = this.writer.write(finding, language, wanted).then((words) => finish(words), (error) => finish(undefined, failureOf(error)));
    return job.done;
  }

  private async inTime(key: string, work: Promise<Prepared>): Promise<Prepared> {
    const deadline = this.deadlines.get(key) ?? Date.now() + LIMIT_MS;
    this.deadlines.set(key, deadline);
    const prepared = await within(Math.max(0, deadline - Date.now()), work);
    if (prepared || this.deadlines.get(key) !== deadline) return prepared ?? {};
    if (this.job?.key === key) this.job = undefined;
    this.resting.set(key, { until: Date.now() + RETRY_MS });
    return {};
  }

  private restOf(key: string) {
    const rest = this.resting.get(key);
    return rest && rest.until > Date.now() ? rest : undefined;
  }
}

function keyOf(finding: Finding, language: Language) {
  const id = fingerprint(`${finding.id}|${language}`);
  const basis = fingerprint(basisOf(finding, lessonFor(finding, language)));
  return { id, basis, key: id + basis };
}
