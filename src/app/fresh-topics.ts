import { mentions } from "./topic-keywords";

const same = (label: string) => label.toLowerCase();

/** Works out which topics the newest messages brought to the open chat, from what Halo has already read. */
export class FreshTopics {
  private chat?: string;
  private readonly known = new Set<string>();
  /**
   * The chat text behind the last list from each source. The model and the keyword list name things differently,
   * so the first list from each only says what was there. Kept in memory only.
   */
  private readonly before = new Map<"ai" | "keywords", string>();
  private readonly fresh = new Set<string>();

  /** Marks belong to one chat, and go when the learner leaves it. */
  open(chat: string): void {
    if (chat !== this.chat) this.reset();
    this.chat = chat;
  }

  /** A finished list for the open chat, and the text it came from. */
  found(labels: readonly string[], source: "ai" | "keywords", text = ""): void {
    const before = this.before.get(source);
    for (const label of labels) {
      // A new name for something they already talked about is not news.
      const isNew = before !== undefined && !this.known.has(same(label)) && mentions(label, text) && !mentions(label, before);
      if (isNew) this.fresh.add(same(label));
      this.known.add(same(label));
    }
    // Messages that were filtered out say nothing about what came before them.
    this.before.set(source, text || before || "");
  }

  /** The learner found what is new, so nothing needs pointing out any more. */
  opened(topic: string): void {
    if (this.fresh.has(same(topic))) this.fresh.clear();
  }

  /** Left undefined when nothing is new. */
  among(labels: readonly string[]): string[] | undefined {
    const fresh = labels.filter((label) => this.fresh.has(same(label)));
    return fresh.length ? fresh : undefined;
  }

  reset(): void {
    this.chat = undefined;
    for (const kept of [this.known, this.before, this.fresh]) kept.clear();
  }
}
