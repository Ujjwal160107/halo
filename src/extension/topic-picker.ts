import { createHash } from "node:crypto";
import { extractTopics } from "../app/chat-topics";
import { FreshTopics } from "../app/fresh-topics";
import { failureOf, type Sarvam } from "../app/mentor";
import { teachTopic } from "../app/topic-teacher";
import type { ChatSource, ChatSummary, ChatView, Language, TopicFinding } from "../shared/view";
import { codexChoices } from "./codex-chats";
import { topicChoices } from "./chats";

export interface ChatFocus { source: ChatSource; title: string; session?: string }

export async function discover(project: string, connected: boolean, focus?: ChatFocus, only?: ChatSource, samples?: Map<string, string>) {
  const [claude, codex] = await Promise.all([
    connected && only !== "codex" ? topicChoices(project, focus?.source === "claude" ? focus.title : "", samples, focus?.source === "claude" ? focus.session : undefined) : undefined,
    only !== "claude" ? codexChoices(project, undefined, focus?.source === "codex" ? focus.title : "", samples, focus?.source === "codex" ? focus.session : undefined) : undefined,
  ]);
  const chats: ChatSummary[] = [];
  for (const [source, result] of [["claude", claude], ["codex", codex]] as const) {
    for (const chat of result?.chats ?? []) chats.push({ ...chat, source, id: source + "/" + chat.id });
  }
  const suggested = claude?.suggestedId ? "claude/" + claude.suggestedId :
    codex?.suggestedId ? "codex/" + codex.suggestedId : undefined;
  return { chats: chats.sort((a, b) => b.modified - a.modified), suggested };
}

export function selectDefault({ chats, suggested }: Awaited<ReturnType<typeof discover>>, focus?: ChatFocus, connected = true): ChatView {
  const terminal = focus?.session ? chats.find(c => c.id === focus.source + "/" + focus.session) : undefined;
  const match = terminal ?? chats.find(c => c.id === suggested);
  const chat = match ?? chats.find(c => c.source === focus?.source) ?? chats[0];
  return chat ? { status: "ready", chats, selected: chat.id, match: terminal ? "terminal" : match ? "title" : focus?.source === "claude" && !connected ? "disconnected" : focus ? "unmatched" : "recent" } : { status: "empty" };
}

/** The panel owns no transcript data. A new scan or selection supersedes pending replies. */
export class TopicPicker {
  private revision = 0;
  private state?: ChatView;
  private cache = new Map<string, {
    allowed: () => boolean;
    result: Promise<{ labels: string[]; finding: TopicFinding }>;
    failed?: boolean;
  }>();
  private samples?: Map<string, string>;
  private readonly fresh = new FreshTopics();
  private scanId = 0;
  private lastFocus?: ChatFocus;
  private filter?: ChatSource;

  resetDiscovery() {
    this.cache.clear();
    this.fresh.reset();
    this.samples = undefined;
    this.state = undefined;
    this.lastFocus = this.filter = undefined;
    this.scanId++;
    this.revision++;
  }

  constructor(
    private project: string,
    private connected: () => boolean,
    /** The client must ask `allowed` before every request, retries included. */
    private client: (allowed: () => boolean) => Sarvam | undefined,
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
    if (!trusted) {
      this.resetDiscovery();
      return this.set({ status: "restricted" });
    }
    const previous = this.state;
    const sameFocus = JSON.stringify(focus) === JSON.stringify(this.lastFocus);
    if (!live || !sameFocus) this.filter = only;
    this.lastFocus = focus;
    const scan = ++this.scanId;
    const leavingChat = !focus && previous?.status === "ready" && ["terminal", "title", "last"].includes(previous.match);
    // Do not unmount the study while rescanning. A different chat replaces it below.
    const studying = previous?.status === "ready" && previous.topic && !previous.error;
    if ((!live || !sameFocus) && !(studying && (sameFocus || leavingChat))) {
      this.revision++;
      this.set({ status: "loading" });
    }
    try {
      const connected = this.connected();
      const enabled = this.remote();
      const keyed = !!this.client(() => false);
      const excerpts = new Map<string, string>();
      const result = await this.scan(this.project, connected, focus, this.filter, excerpts);
      if (scan !== this.scanId || connected !== this.connected() || enabled !== this.remote()) return;
      const next = selectDefault(result, focus, connected);
      if (next.status !== "ready") {
        this.revision++;
        this.samples = undefined;
        return this.set(next);
      }
      if (live && previous?.status === "ready" && result.chats.some(c => c.id === previous.selected)) {
        if (sameFocus && previous.match === "chosen") {
          next.selected = previous.selected;
          next.match = "chosen";
        } else if (leavingChat) {
          next.selected = previous.selected;
          next.match = "last";
        }
      }
      const id = next.selected;
      // Without consent and a key an excerpt is only compared here. It is never kept for a request.
      const samples = enabled && keyed ? excerpts : undefined;
      const text = samples?.get(id);
      this.fresh.open(id);
      const current = this.state;
      // An agent keeps writing while the learner reads, so new messages in this chat leave the lesson open.
      const same = current?.status === "ready" && current.selected === id;
      this.samples = samples;
      // File events for other chats should not cancel an explanation in progress.
      if ((sameFocus || leavingChat) && same && current.topic && !current.answer && !current.error) return;
      const rev = ++this.revision;
      const allowed = () => rev === this.revision && this.remote() && (!id.startsWith("claude/") || this.connected());
      next.finding = !keyed ? "no-key" : !enabled ? "off" : !text ? "filtered" : "checking";
      const labelsNow = () => next.chats.find(c => c.id === id)!.labels;
      next.fresh = this.fresh.among(labelsNow());
      if (text && allowed()) {
        const key = createHash("sha256").update(id).update("\0").update(text).digest("hex");
        if (!live && this.cache.get(key)?.failed) this.cache.delete(key);
        if (!this.cache.has(key) && !(same && current.answer)) this.set({ ...next });
        const { labels, finding } = await this.labelsFor(key, text, allowed);
        if (!allowed()) return;
        next.finding = finding;
        if (labels.length) next.chats = next.chats.map(c => c.id === id ? { ...c, labels } : c);
      }
      this.fresh.found(labelsNow(), next.finding === "ai" ? "ai" : "keywords", excerpts.get(id));
      next.fresh = this.fresh.among(labelsNow());
      if (same && current.topic && (current.answer || current.error)) {
        // A learner can pick a local label while the model is still finding alternatives.
        const selected = next.chats.find(c => c.id === id)!;
        if (!selected.labels.includes(current.topic)) selected.labels = [current.topic, ...selected.labels].slice(0, 5);
        Object.assign(next, { topic: current.topic, answer: current.answer, error: current.error });
      }
      if (JSON.stringify(this.state) !== JSON.stringify(next)) this.set(next);
    } catch {
      if (scan === this.scanId) this.set({ status: "failed" });
    }
  }

  private labelsFor(key: string, text: string, allowed: () => boolean) {
    const known = this.cache.get(key);
    if (known) {
      known.allowed = allowed;
      return known.result;
    }
    const search = { allowed, failed: false, result: Promise.resolve<{ labels: string[]; finding: TopicFinding }>({ labels: [], finding: "no-key" }) };
    const client = this.client(() => search.allowed());
    if (!client) return search.result;
    search.result = extractTopics(client, text).then(labels => ({
      labels, finding: labels.length ? "ai" as const : "none" as const,
    })).catch(error => {
      search.failed = true;
      if (!search.allowed() && this.cache.get(key) === search) this.cache.delete(key);
      return { labels: [], finding: failureOf(error) };
    });
    if (this.cache.size >= 32) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, search);
    return search.result;
  }

  select(id: string) {
    const state = this.state;
    if (state?.status !== "ready" || !state.chats.some(c => c.id === id)) return;
    this.scanId++;
    this.revision++;
    this.fresh.open(id);
    this.set({ status: "ready", chats: state.chats, selected: id, match: "chosen",
      finding: this.remote() ? "checking" : state.finding });
    if (this.remote()) return this.refresh(true, this.lastFocus, this.filter, true);
  }

  async explain(id: string, topic: string) {
    const state = this.state;
    if (state?.status !== "ready" || state.selected !== id || (state.topic && !state.answer && !state.error)) return;
    const chat = state.chats.find(c => c.id === id);
    if (!chat?.labels.includes(topic) || (chat.source === "claude" && !this.connected())) return;
    const conversation = this.remote() ? this.samples?.get(id) : undefined;
    const rev = this.revision + 1;
    const wanted = () => rev === this.revision && (chat.source !== "claude" || this.connected()) && (!conversation || this.remote());
    const client = this.client(wanted);
    if (!client) return this.set({ ...state, topic, answer: undefined, error: "key" });
    this.revision = rev;
    this.fresh.opened(topic);
    const pending = { ...state, fresh: this.fresh.among(chat.labels), topic, answer: undefined, error: undefined };
    this.set(pending);
    try {
      const language = this.language();
      const lesson = await teachTopic(client, language, { topic, conversation }, wanted,
        (stage) => { if (wanted()) this.set({ ...pending, stage }); });
      if (!wanted() || this.language() !== language) return;
      this.set({ ...pending, answer: lesson.line.text });
      return { id, topic, language, conversation, ...lesson };
    } catch (error) {
      if (wanted()) this.set({ ...pending, error: failureOf(error) });
    }
  }
}
