/** Works out which topics the newest messages brought to a chat. It only compares lists Halo already has. */
export class FreshTopics {
  private chat?: string;
  private known = new Set<string>();
  /** The model and the keyword list name things differently, so the first list from each only says what was there. */
  private sources = new Set<"ai" | "keywords">();
  private fresh = new Set<string>();

  /** A finished list for the open chat. */
  found(chat: string, labels: readonly string[], source: "ai" | "keywords"): void {
    if (chat !== this.chat) this.reset();
    this.chat = chat;
    if (this.sources.has(source)) for (const label of labels) if (!this.known.has(label)) this.fresh.add(label);
    this.sources.add(source);
    for (const label of labels) this.known.add(label);
  }

  /** The learner found what is new, so nothing needs pointing out any more. */
  opened(topic: string): void {
    if (this.fresh.has(topic)) this.fresh.clear();
  }

  /** Left undefined when nothing is new. */
  among(chat: string, labels: readonly string[]): string[] | undefined {
    const fresh = chat === this.chat ? labels.filter((label) => this.fresh.has(label)) : [];
    return fresh.length ? fresh : undefined;
  }

  reset(): void {
    this.chat = undefined;
    for (const set of [this.known, this.sources, this.fresh]) set.clear();
  }
}
