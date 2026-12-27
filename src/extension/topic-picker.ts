import { createHash } from "node:crypto";
import { explainTopic, extractTopics } from "../app/chat-topics";
import { failureOf, type Sarvam } from "../app/mentor";
import type { ChatSource, ChatSummary, ChatView, Language } from "../shared/view";
import { codexChoices } from "./codex-chats";
import { topicChoices } from "./chats";

export interface ChatFocus { source: ChatSource; title: string; session?: string }

export async function discover(project: string, connected: boolean, focus?: ChatFocus, only?: ChatSource, samples?: Map<string, string>) {
  const [claude, codex] = await Promise.all([
    connected && only !== "codex" ? topicChoices(project, focus?.source === "claude" ? focus.title : "", samples) : undefined,
    only !== "claude" ? codexChoices(project, undefined, focus?.source === "codex" ? focus.title : "", samples) : undefined,
  ]);
  const chats: ChatSummary[] = [];
  for (const [source, result] of [["claude", claude], ["codex", codex]] as const) {
    for (const chat of result?.chats ?? []) chats.push({ ...chat, source, id: source + "/" + chat.id });
  }
  const suggested = claude?.suggestedId ? "claude/" + claude.suggestedId :
    codex?.suggestedId ? "codex/" + codex.suggestedId : undefined;
  return { chats: chats.sort((a, b) => b.modified - a.modified), suggested };
}

export function selectDefault({ chats, suggested }: Awaited<ReturnType<typeof discover>>, focus?: ChatFocus): ChatView {
  const terminal = chats.find(c => c.id === focus?.source + "/" + focus?.session);
  const match = terminal ?? chats.find(c => c.id === suggested);
  const chat = match ?? chats.find(c => c.source === focus?.source) ?? chats[0];
  return chat ? { status: "ready", chats, selected: chat.id, match: terminal ? "terminal" : match ? "title" : "recent" } : { status: "empty" };
}

/** The panel owns no transcript data. A new scan or selection supersedes pending replies. */
export class TopicPicker {
  private revision = 0;
  private state?: ChatView;
  private cache = new Map<string, Promise<string[]>>();
  private samples?: Map<string, string>;
  private scans = 0;
  private queued?: () => void;

  private drain() {
    if (this.scans) return;
    const refresh = this.queued;
    this.queued = undefined;
    refresh?.();
  }
  private lastFocus?: ChatFocus;
  private filter?: ChatSource;

  resetDiscovery() {
    this.cache.clear();
    this.samples = undefined;
    this.state = undefined;
    this.queued = undefined;
    this.revision++;
  }

  constructor(
    private project: string,
    private connected: () => boolean,
    private client: () => Sarvam | undefined,
    private language: () => Language,
    private publish: (state: ChatView) => void,
    private scan = discover,
    private remote = () => false,
  ) {}

  private set(state: ChatView) {
    this.state = state;
    this.publish(state);
  }

  async refresh(trusted: boolean, focus?: ChatFocus, only?: ChatSource, live = false) {
    const previous = this.state;
    const sameFocus = JSON.stringify(focus) === JSON.stringify(this.lastFocus);
    if (trusted && live && sameFocus && (this.scans || (previous?.status === "ready" && previous.topic && !previous.answer && !previous.error))) {
      this.queued = () => void this.refresh(trusted, focus, only, true);
      return;
    }
    this.queued = undefined;
    if (!live || !sameFocus) this.filter = only;
    const rev = ++this.revision;
    this.lastFocus = focus;
    if (!trusted) {
      this.resetDiscovery();
      return this.set({ status: "restricted" });
    }
    this.scans++;
    if (!live) this.set({ status: "loading" });
    try {
      const client = this.remote() ? this.client() : undefined;
      const samples = client ? new Map<string, string>() : undefined;
      const result = await this.scan(this.project, this.connected(), focus, this.filter, samples);
      if (rev !== this.revision) return;
      const choose = () => {
        if (live && sameFocus && previous?.status === "ready" && previous.match === "chosen" &&
            result.chats.some(c => c.id === previous.selected)) {
          return { status: "ready" as const, selected: previous.selected, match: "chosen" as const, chats: result.chats };
        }
        return selectDefault(result, focus);
      };
      const candidate = choose();
      const text = candidate.status === "ready" && samples?.get(candidate.selected);
      if (text && client && this.remote()) {
        const labels = await this.labelsFor(client, text);
        if (rev !== this.revision || !this.remote()) return;
        if (labels.length) {
          result.chats = result.chats.map(c => c.id === candidate.selected ? { ...c, labels } : c);
        }
      }
      // Keep chats with no local keywords available for manual AI discovery.
      const found = result.chats.some(c => c.labels.length && candidate.status === "ready" && c.id === candidate.selected);
      result.chats = result.chats.filter(c => c.labels.length || (found && samples?.has(c.id)));
      const next: ChatView = choose();
      const unchanged = next.status === "ready" && this.samples?.get(next.selected) === samples?.get(next.selected);
      this.samples = samples;
      if (unchanged && previous?.status === "ready" && next.status === "ready" && previous.selected === next.selected &&
          (previous.answer || previous.error) && next.chats.some(c => c.id === next.selected && c.labels.includes(previous.topic!))) {
        Object.assign(next, { topic: previous.topic, answer: previous.answer, error: previous.error });
      }
      if (!live || JSON.stringify(previous) !== JSON.stringify(next)) this.set(next);
    } catch {
      if (rev === this.revision && !live) this.set({ status: "failed" });
    } finally { this.scans--; this.drain(); }
  }

  private labelsFor(client: Sarvam, text: string) {
    const key = createHash("sha256").update(text).digest("hex");
    let request = this.cache.get(key);
    if (!request) {
      request = extractTopics(client, text).catch(() => []);
      if (this.cache.size >= 32) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(key, request);
    }
    return request;
  }

  select(id: string) {
    const state = this.state;
    if (state?.status !== "ready" || !state.chats.some(c => c.id === id)) return;
    this.revision++;
    this.set({ status: "ready", chats: state.chats, selected: id, match: "chosen" });
    if (this.remote()) return this.refresh(true, this.lastFocus, this.filter, true);
  }

  async explain(id: string, topic: string) {
    const state = this.state;
    if (state?.status !== "ready" || state.selected !== id || (state.topic && !state.answer && !state.error)) return;
    const chat = state.chats.find(c => c.id === id);
    if (!chat?.labels.includes(topic) || (chat.source === "claude" && !this.connected())) return;
    const client = this.client();
    if (!client) return this.set({ ...state, topic, answer: undefined, error: "key" });
    const rev = ++this.revision;
    const pending = { ...state, topic, answer: undefined, error: undefined };
    this.set(pending);
    try {
      const conversation = this.remote() ? this.samples?.get(id) : undefined;
      const wanted = () => rev === this.revision && (!conversation || this.remote());
      const answer = await explainTopic(client, this.language(), topic, chat.labels, conversation, wanted);
      if (!answer.trim()) throw new Error("Empty topic explanation");
      if (rev === this.revision) this.set({ ...pending, answer });
    } catch (error) {
      if (rev === this.revision) this.set({ ...pending, error: failureOf(error) });
    } finally { this.drain(); }
  }
}
