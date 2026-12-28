import { SarvamClient } from "../src/sarvam/client";
import { describe, expect, it, vi } from "vitest";
import type { Sarvam } from "../src/app/mentor";
import { selectDefault, TopicPicker } from "../src/extension/topic-picker";
import { lessonReply, lessonShown } from "./topic-lesson";
import type { ChatSummary, ChatView } from "../src/shared/view";

const chats: ChatSummary[] = [
  { id: "codex/2", source: "codex", labels: ["OAuth"], modified: 3 },
  { id: "claude/1", source: "claude", labels: ["Redis"], modified: 2 },
  { id: "codex/1", source: "codex", labels: ["JWT"], modified: 1 },
];
const result = { chats, suggested: undefined };

it("prefers a unique tab match, then provider recency, then project recency", () => {
  expect(selectDefault({ ...result, suggested: "codex/1" })).toMatchObject({ selected: "codex/1", match: "title" });
  expect(selectDefault(result, { source: "claude", title: "unknown" })).toMatchObject({ selected: "claude/1", match: "unmatched" });
  expect(selectDefault(result)).toMatchObject({ selected: "codex/2", match: "recent" });
});

it("does not scan in restricted mode and discards out-of-order results", async () => {
  let resolve!: (r: typeof result) => void;
  const scan = vi.fn(async () => result).mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  const publish = vi.fn();
  const picker = new TopicPicker("/project", () => false, () => undefined, () => "english", publish, scan);
  await picker.refresh(false);
  expect(scan).not.toHaveBeenCalled();
  expect(publish).toHaveBeenLastCalledWith({ status: "restricted" });
  const old = picker.refresh(true);
  await picker.refresh(true);
  resolve({ chats: [], suggested: undefined });
  await old;
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ selected: "codex/2" }));
});

it("requires a valid selection and discards an answer after switching chats", async () => {
  const chat = vi.fn(async () => lessonReply("An explanation"));
  const client = { chat, write: chat, choose: async () => ({ choice: "right", confidence: 1 }) } as unknown as Sarvam;
  let last: ChatView | undefined;
  const picker = new TopicPicker("/project", () => true, () => client, () => "english", s => last = s, async () => result);
  await picker.refresh(true);
  await picker.explain("codex/2", "Redis");
  await picker.explain("claude/1", "Redis");
  expect(chat).not.toHaveBeenCalled();
  const pending = picker.explain("codex/2", "OAuth");
  picker.select("claude/1");
  await pending;
  expect(last).toMatchObject({ selected: "claude/1", match: "chosen" });
  expect(last).not.toHaveProperty("answer");
});

it("ends a timed-out request and lets the learner retry", async () => {
  let client: Sarvam | undefined = new SarvamClient({
    apiKey: "test", timeoutMs: 5,
    fetch: async (_, init) => new Promise((_, reject) => {
      init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason));
    }),
  });
  const publish = vi.fn();
  const picker = new TopicPicker("/project", () => true, () => client, () => "english", publish, async () => result);
  await picker.refresh(true);
  const ask = () => picker.explain("codex/2", "OAuth");
  await ask();
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ topic: "OAuth", error: "offline" }));
  client = undefined;
  await ask();
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ error: "key" }));
  const chat = vi.fn().mockResolvedValueOnce(" ").mockResolvedValueOnce(" ").mockResolvedValueOnce(lessonReply("An explanation"));
  client = { chat, write: chat, choose: async () => ({ choice: "right", confidence: 1 }) } as unknown as Sarvam;
  await ask();
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ error: "rejected" }));
  await ask();
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ answer: lessonShown("An explanation"), error: undefined }));
});

function livePicker() {
  const samples = new Map([["codex/2", "Redis for menus with OAuth"], ["claude/1", "Redis for carts"]]);
  const chat = vi.fn().mockResolvedValue('["Redis"]');
  const choose = vi.fn().mockResolvedValue({ choice: "right", confidence: 1 });
  const publish = vi.fn();
  const options = { active: true, key: true };
  const picker = new TopicPicker("/p", () => true,
    () => options.key ? { chat, write: chat, choose } as unknown as Sarvam : undefined, () => "english", publish,
    async (_, __, ___, ____, capture) => {
      samples.forEach((text, id) => capture?.set(id, text));
      return structuredClone(result);
    }, () => options.active);
  return { samples, chat, choose, picker, options, latest: () => publish.mock.calls.at(-1)![0] };
}

it("uses AI alone, reuses discovery and keeps the lesson open while the chat moves on", async () => {
  const { chat, choose, samples, picker, latest } = livePicker();
  await picker.refresh(true);
  expect(latest().chats[0].labels).toEqual(["Redis"]);
  chat.mockResolvedValueOnce(lessonReply("The menu is cached. What if it changes?"));
  await picker.explain("codex/2", "Redis");
  expect(choose.mock.calls[0]![0].conversation).toBe(samples.get("codex/2"));
  await picker.refresh(true, undefined, undefined, true);
  expect(latest().answer).toContain("menu");
  expect(chat).toHaveBeenCalledTimes(2);
  samples.set("codex/2", "JWT for receipts");
  chat.mockResolvedValueOnce('["JWT"]');
  await picker.refresh(true, undefined, undefined, true);
  expect(chat).toHaveBeenCalledTimes(3);
  expect(latest().answer).toContain("menu");
  expect(latest().chats[0].labels).toEqual(["Redis", "JWT"]);
  expect(JSON.stringify(chat.mock.calls)).not.toContain("carts");
  await picker.select("claude/1");
  expect(latest().answer).toBeUndefined();
});

it("uses only the new chat after a switch and stops checking the superseded draft", async () => {
  const { chat, choose, picker, latest } = livePicker();
  await picker.refresh(true);
  chat.mockResolvedValueOnce(lessonReply("What if the menu changes?"));
  const old = picker.explain("codex/2", "Redis");
  await picker.select("claude/1");
  await old;
  expect(choose).not.toHaveBeenCalled();
  chat.mockResolvedValueOnce(lessonReply("The cart uses Redis. What if Redis fails?"));
  await picker.explain("claude/1", "Redis");
  expect(choose.mock.calls[0]![0].conversation).toBe("Redis for carts");
  expect(latest().answer).toContain("cart");
});

it("uses local keywords on discovery failure and a general explanation for empty excerpts", async () => {
  const { chat, choose, samples, picker, latest } = livePicker();
  chat.mockRejectedValueOnce(Error("offline"));
  await picker.refresh(true, undefined, undefined, true);
  expect(latest().chats[0].labels).toEqual(["OAuth"]);
  await picker.refresh(true, undefined, undefined, true);
  expect(chat).toHaveBeenCalledTimes(1);
  samples.clear();
  await picker.refresh(true);
  chat.mockResolvedValueOnce(lessonReply("An explanation"));
  await picker.explain("codex/2", "OAuth");
  expect(choose.mock.calls[0]![0].conversation).toBeUndefined();
  expect(latest().answer).toBe(lessonShown("An explanation"));
});

it("does no remote discovery without a key, while hidden or without trust", async () => {
  const { chat, options, picker } = livePicker();
  options.key = false;
  await picker.refresh(true);
  options.key = true;
  options.active = false;
  await picker.refresh(true);
  options.active = true;
  await picker.refresh(false);
  expect(chat).not.toHaveBeenCalled();
});

it("drops a grounded answer when consent is disabled even if the local label is identical", async () => {
  const { chat, picker, latest, options } = livePicker();
  chat.mockResolvedValueOnce('["OAuth"]').mockResolvedValueOnce(lessonReply("OAuth for menus. What if access expires?"));
  await picker.refresh(true);
  await picker.explain("codex/2", "OAuth");
  expect(latest().answer).toContain("menus");
  options.active = false;
  picker.resetDiscovery();
  await picker.refresh(true);
  expect(latest().answer).toBeUndefined();
  expect(chat).toHaveBeenCalledTimes(2);
});

it("reports the discovery failure until an explicit retry succeeds", async () => {
  const { picker, chat, latest } = livePicker();
  chat.mockRejectedValueOnce(Error("temporary"));
  await picker.refresh(true);
  expect(latest().finding).toBe("rejected");
  await picker.refresh(true, undefined, undefined, true);
  expect(chat).toHaveBeenCalledTimes(1);
  await picker.refresh(true);
  expect(latest().finding).toBe("ai");
  expect(chat).toHaveBeenCalledTimes(2);
});

it("publishes local labels first and ignores slow discovery after a new message", async () => {
  const { picker, chat, latest, samples } = livePicker();
  let finish!: (text: string) => void;
  chat.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce('["JWT"]');
  const old = picker.refresh(true);
  await vi.waitFor(() => expect(latest().finding).toBe("checking"));
  samples.set("codex/2", "JWT validation");
  await picker.refresh(true, undefined, undefined, true);
  finish('["Redis"]');
  await old;
  expect(latest().chats[0].labels).toEqual(["JWT"]);
  expect(latest().finding).toBe("ai");
});

it("keeps a matched chat when returning to code and distinguishes disconnected Claude", async () => {
  const publish = vi.fn();
  const picker = new TopicPicker("/p", () => false, () => undefined, () => "english", publish,
    async () => ({ ...result, chats: chats.filter(c => c.source === "codex") }));
  await picker.refresh(true, { source: "codex", title: "", session: "1" });
  await picker.refresh(true, undefined, undefined, true);
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ selected: "codex/1", match: "last", finding: "no-key" }));
  await picker.refresh(true, { source: "claude", title: "Unavailable" }, undefined, true);
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ match: "disconnected" }));
});

it("keeps a chosen explanation when focus moves from its tab to code", async () => {
  const { picker, chat, latest } = livePicker();
  const focus = { source: "codex" as const, title: "", session: "2" };
  await picker.refresh(true, focus);
  chat.mockResolvedValueOnce(lessonReply("A menu can have cached prices."));
  await picker.explain("codex/2", "Redis");
  await picker.refresh(true, undefined, undefined, true);
  expect(latest()).toMatchObject({ selected: "codex/2", match: "last", answer: lessonShown("A menu can have cached prices.") });
});

it("shows the step it is at, and drops it with the answer or when the learner moves on", async () => {
  const { picker, chat, choose, latest } = livePicker();
  await picker.refresh(true);
  let score!: (value: unknown) => void;
  choose.mockReturnValueOnce(new Promise((resolve) => { score = resolve; }));
  chat.mockResolvedValueOnce(lessonReply("Cache the menu."));
  const pending = picker.explain("codex/2", "Redis");
  expect(latest()).toMatchObject({ topic: "Redis", stage: "reading" });
  await vi.waitFor(() => expect(latest().stage).toBe("checking"));
  score({ choice: "right", confidence: 1 });
  await pending;
  expect(latest().answer).toBeDefined();
  expect(latest().stage).toBeUndefined();

  chat.mockResolvedValueOnce("unreadable");
  const left = picker.explain("codex/2", "Redis");
  await picker.select("claude/1");
  await left;
  expect(latest().stage).toBeUndefined();
});

describe("new topics", () => {
  const live = (picker: TopicPicker) => picker.refresh(true, undefined, undefined, true);
  /** The agent wrote something, and the model names these topics in it. */
  function agentWrites({ samples, chat }: ReturnType<typeof livePicker>, text: string, ...labels: string[]) {
    samples.set("codex/2", text);
    chat.mockResolvedValueOnce(JSON.stringify(labels));
  }

  it("marks what the newest messages brought, until one is opened", async () => {
    const all = livePicker();
    const { picker, chat, latest } = all;
    await picker.refresh(true);
    expect(latest()).toMatchObject({ finding: "ai", fresh: undefined });
    agentWrites(all, "Redis and JWT with Docker", "Redis", "JWT", "Docker");
    await live(picker);
    expect(latest().fresh).toEqual(["JWT", "Docker"]);
    await live(picker);
    expect(latest().fresh).toEqual(["JWT", "Docker"]);
    expect(chat).toHaveBeenCalledTimes(2);

    chat.mockResolvedValueOnce(lessonReply("Redis is fast."));
    await picker.explain("codex/2", "Redis");
    expect(latest().fresh).toEqual(["JWT", "Docker"]);
    chat.mockResolvedValueOnce(lessonReply("A token."));
    const opening = picker.explain("codex/2", "JWT");
    expect(latest().fresh).toBeUndefined();
    await opening;
    await live(picker);
    expect(latest()).toMatchObject({ topic: "JWT", fresh: undefined });
  });

  it("marks them beside an open lesson, and forgets them with the chat", async () => {
    const all = livePicker();
    const { picker, chat, latest } = all;
    await picker.refresh(true);
    chat.mockResolvedValueOnce(lessonReply("Redis is fast."));
    await picker.explain("codex/2", "Redis");
    agentWrites(all, "JWT for receipts", "JWT");
    await live(picker);
    expect(latest()).toMatchObject({ answer: expect.any(String), fresh: ["JWT"] });
    await picker.select("claude/1");
    expect(latest().fresh).toBeUndefined();
    await picker.select("codex/2");
    expect(latest()).toMatchObject({ selected: "codex/2", finding: "ai", fresh: undefined });
  });

  it("does not take the keyword list for news when the model answers, or fails, for the first time", async () => {
    const all = livePicker();
    const { picker, chat, samples, latest } = all;
    all.options.active = false;
    await picker.refresh(true);
    all.options.active = true;
    await picker.refresh(true);
    expect(latest()).toMatchObject({ finding: "ai", fresh: undefined });
    samples.set("codex/2", "Redis again");
    chat.mockRejectedValueOnce(new Error("offline"));
    await live(picker);
    expect(latest()).toMatchObject({ finding: "rejected", fresh: undefined });
  });

  it("works from keywords alone, without any request", async () => {
    let labels = ["OAuth"];
    let text = "OAuth login";
    const publish = vi.fn();
    const client = vi.fn(() => undefined);
    const picker = new TopicPicker("/p", () => true, client, () => "english", publish,
      async (_, __, ___, ____, capture) => (capture?.set("codex/2", text), { chats: [{ ...chats[0]!, labels }], suggested: undefined }));
    const fresh = () => (publish.mock.calls.at(-1)![0] as Extract<ChatView, { status: "ready" }>).fresh;
    await picker.refresh(true);
    expect(fresh()).toBeUndefined();
    labels = ["JWT", "OAuth"];
    text = "OAuth login\nThen a JWT";
    await live(picker);
    expect(fresh()).toEqual(["JWT"]);
    // It left the list, so there is nothing to mark. Coming back does not make it new.
    labels = ["OAuth"];
    await live(picker);
    expect(fresh()).toBeUndefined();
    picker.resetDiscovery();
    labels = ["Redis"];
    await picker.refresh(true);
    expect(fresh()).toBeUndefined();
  });

  it.each([
    ["in another case", "Redis for menus with OAuth\nThanks", ["REDIS"]],
    ["under a name the chat already used", "Redis for menus with OAuth\nThanks", ["OAuth"]],
    ["under a name for what the chat already described", "Redis for menus with a login\nThanks", ["Authentication"]],
    ["under a name nobody used", "Redis for menus\nThanks", ["Read-through storage"]],
  ])("does not mark a topic the model now gives %s", async (_, text, labels) => {
    const all = livePicker();
    all.samples.set("codex/2", text.split("\n")[0]!);
    await all.picker.refresh(true);
    // Quoted, so an unnamed concept gets through too.
    all.samples.set("codex/2", text);
    all.chat.mockResolvedValueOnce(JSON.stringify(labels.map((topic) => ({ topic, quote: "Redis for menus" }))));
    await live(all.picker);
    expect(all.latest().chats[0].labels).toEqual(labels);
    expect(all.latest().fresh).toBeUndefined();
  });

  it("does not bring a mark back when the learner leaves the chat and returns before it was read", async () => {
    const all = livePicker();
    const { picker, latest } = all;
    await picker.refresh(true);
    agentWrites(all, "Redis and JWT", "Redis", "JWT");
    await live(picker);
    expect(latest().fresh).toEqual(["JWT"]);
    all.chat.mockReturnValueOnce(new Promise(() => {}));
    void picker.select("claude/1");
    await picker.select("codex/2");
    expect(latest()).toMatchObject({ selected: "codex/2", fresh: undefined });
  });
});

it("preserves pending work and the mounted study across refreshes with only metadata changes", async () => {
  const { picker, chat, latest, samples } = livePicker();
  await picker.refresh(true);
  let resolve!: (value: string) => void;
  chat.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const pending = picker.explain("codex/2", "Redis");
  latest().chats[0].modified = 999;
  await picker.refresh(true, undefined, undefined, true);
  expect(latest().topic).toBe("Redis");
  resolve(lessonReply("Cache the menu."));
  await pending;
  expect(latest().answer).toBe(lessonShown("Cache the menu."));
  latest().chats[0].modified = 1000;
  await picker.refresh(true);
  expect(latest().answer).toBe(lessonShown("Cache the menu."));
  expect(latest().chats[0].modified).toBe(3);
  expect(chat).toHaveBeenCalledTimes(2);
  samples.set("codex/2", "Redis for something different");
  await picker.refresh(true);
  expect(latest().answer).toBe(lessonShown("Cache the menu."));
});
