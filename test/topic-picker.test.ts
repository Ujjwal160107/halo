import { SarvamClient } from "../src/sarvam/client";
import { expect, it, vi } from "vitest";
import type { Sarvam } from "../src/app/mentor";
import { selectDefault, TopicPicker } from "../src/extension/topic-picker";
import type { ChatSummary, ChatView } from "../src/shared/view";

const chats: ChatSummary[] = [
  { id: "codex/2", source: "codex", labels: ["OAuth"], modified: 3 },
  { id: "claude/1", source: "claude", labels: ["Redis"], modified: 2 },
  { id: "codex/1", source: "codex", labels: ["JWT"], modified: 1 },
];
const result = { chats, suggested: undefined };

it("prefers a unique tab match, then provider recency, then project recency", () => {
  expect(selectDefault({ ...result, suggested: "codex/1" })).toMatchObject({ selected: "codex/1", match: "title" });
  expect(selectDefault(result, { source: "claude", title: "unknown" })).toMatchObject({ selected: "claude/1", match: "recent" });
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
  const chat = vi.fn(async () => "An explanation");
  const client = { chat, choose: async () => ({ choice: "right", confidence: 1 }) } as unknown as Sarvam;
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
  const chat = vi.fn().mockResolvedValueOnce(" ").mockResolvedValueOnce("An explanation");
  client = { chat, choose: async () => ({ choice: "right", confidence: 1 }) } as unknown as Sarvam;
  await ask();
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ error: "rejected" }));
  await ask();
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ answer: "An explanation", error: undefined }));
});
