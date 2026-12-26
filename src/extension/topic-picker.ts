import { explainTopic } from "../app/chat-topics";
import { failureOf, type Sarvam } from "../app/mentor";
import type { ChatSource, ChatSummary, ChatView, Language } from "../shared/view";
import { codexChoices } from "./codex-chats";
import { topicChoices } from "./chats";

export interface ChatFocus { source: ChatSource; title: string }

export async function discover(project: string, connected: boolean, focus?: ChatFocus, only?: ChatSource) {
  const [claude, codex] = await Promise.all([
    connected && only !== "codex" ? topicChoices(project, focus?.source === "claude" ? focus.title : "") : undefined,
    only !== "claude" ? codexChoices(project, undefined, focus?.source === "codex" ? focus.title : "") : undefined,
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
  const match = chats.find(c => c.id === suggested);
  const chat = match ?? chats.find(c => c.source === focus?.source) ?? chats[0];
  return chat ? { status: "ready", chats, selected: chat.id, match: match ? "title" : "recent" } : { status: "empty" };
}

/** The panel owns no transcript data. A new scan or selection supersedes pending replies. */
export class TopicPicker {
  private revision = 0;
  private state?: ChatView;

  constructor(
    private project: string,
    private connected: () => boolean,
    private client: () => Sarvam | undefined,
    private language: () => Language,
    private publish: (state: ChatView) => void,
    private scan = discover,
  ) {}

  private set(state: ChatView) {
    this.state = state;
    this.publish(state);
  }

  async refresh(trusted: boolean, focus?: ChatFocus, only?: ChatSource) {
    const rev = ++this.revision;
    if (!trusted) return this.set({ status: "restricted" });
    const previous = this.state;
    this.set({ status: "loading" });
    try {
      const result = await this.scan(this.project, this.connected(), focus, only);
      if (rev !== this.revision) return;
      const next = selectDefault(result, focus);
      if (previous?.status === "ready" && next.status === "ready" && previous.selected === next.selected &&
          previous.answer && next.chats.some(c => c.id === next.selected && c.labels.includes(previous.topic!))) {
        this.set({ ...next, topic: previous.topic, answer: previous.answer });
      } else this.set(next);
    } catch {
      if (rev === this.revision) this.set({ status: "failed" });
    }
  }

  select(id: string) {
    const state = this.state;
    if (state?.status !== "ready" || !state.chats.some(c => c.id === id)) return;
    this.revision++;
    this.set({ status: "ready", chats: state.chats, selected: id, match: "chosen" });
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
      const answer = await explainTopic(client, this.language(), topic, chat.labels);
      if (!answer.trim()) throw new Error("Empty topic explanation");
      if (rev === this.revision) this.set({ ...pending, answer });
    } catch (error) {
      if (rev === this.revision) this.set({ ...pending, error: failureOf(error) });
    }
  }
}
