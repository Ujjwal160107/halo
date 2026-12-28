import { expect, it, vi } from "vitest";
import { resolve } from "node:path";
import { excerpt, prose } from "../src/app/chat-turns";
import { extractTopics } from "../src/app/chat-topics";
import type { Sarvam } from "../src/app/mentor";
import { addHooks, parseEvent, removeHooks } from "../src/extension/claude-hooks";
import { ancestry } from "../src/extension/terminal";
import { TopicPicker } from "../src/extension/topic-picker";
import { lessonReply, lessonShown } from "./topic-lesson";
import type { ChatView } from "../src/shared/view";

it("keeps existing Codex hooks and handles multi-file patches, moves and deletes", () => {
  const config = { description: "keep", hooks: { Stop: [{ hooks: [{ type: "command", command: "custom" }] }] } };
  const added = addHooks(JSON.stringify(config), "ours", true);
  expect(addHooks(added, "ours", true)).toEqual(added);
  expect(JSON.parse(removeHooks(added, "ours"))).toEqual(config);
  const command = "*** Begin Patch\n*** Add File: order.ts\n+createOrder();\n*** Delete File: old.ts\n*** Update File: a.ts\n*** Move to: b.ts\n@@\n-old\n+save();\n*** End Patch";
  const event = { hook_event_name: "PostToolUse", session_id: "id", cwd: "/p", tool_name: "apply_patch", tool_input: { command } };
  expect(parseEvent(JSON.stringify(event))).toMatchObject({ kind: "patch", edits: [
    { file: resolve("/p/order.ts"), written: "createOrder();" }, { file: resolve("/p/b.ts"), written: "save();" },
  ] });
  expect(parseEvent(JSON.stringify({ ...event, tool_response: { success: false } }))).toBeUndefined();
});

it("maps a CLI through intermediate processes without matching sibling shells", () => {
  expect([...ancestry(55, "55 44\n44 33\n33 1\n12 33")]).toEqual([55,44,33]);
});

it("removes sensitive lines before sending and rejects ungrounded model suggestions", async () => {
  const text = excerpt([{ who: "learner", text: prose("API_KEY=abc123\nmail user@example.org\n```\ncode();\n```\nExplain Bloom filters") }]);
  expect(text).toBe("Learner: Explain Bloom filters");
  const chat = vi.fn(async () => '["Bloom filters","bloom filters","Imaginary","<tag>"]');
  expect(await extractTopics({ chat } as unknown as Sarvam, text)).toEqual(["Bloom filters"]);
});

it("discovers a previously unknown topic, caches it and uses it for a checked explanation", async () => {
  const chat = vi.fn().mockResolvedValueOnce('["Bloom filters"]').mockResolvedValueOnce(lessonReply("A probabilistic data structure. Could it give a false positive?"));
  const client = { chat, write: chat, choose: async () => ({ choice: "right", confidence: 1 }) } as unknown as Sarvam;
  const publish = vi.fn<(state: ChatView) => void>();
  let enabled = false;
  const picker = new TopicPicker("/p", () => false, () => client, () => "english", publish,
    async (_project, _connected, _focus, _only, samples) => {
      samples?.set("codex/1", "Explain Bloom filters");
      return { chats: [{ id: "codex/1", source: "codex", labels: [], modified: 1 }], suggested: undefined };
    }, () => enabled);
  await picker.refresh(true);
  expect(chat).not.toHaveBeenCalled();
  enabled = true;
  await picker.refresh(true);
  await picker.refresh(true, undefined, undefined, true);
  expect(chat).toHaveBeenCalledTimes(1);
  await picker.explain("codex/1", "Bloom filters");
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ answer: lessonShown("A probabilistic data structure. Could it give a false positive?") }));
  expect(JSON.stringify(publish.mock.calls)).not.toContain("Explain Bloom filters");
});

it("applies the latest terminal switch even when discovery is still running", async () => {
  const publish = vi.fn<(state: ChatView) => void>();
  const picker = new TopicPicker("/p", () => false, () => undefined, () => "english", publish,
    async () => ({ chats: ["a", "b"].map(id => ({
      id: "codex/" + id, source: "codex" as const, labels: ["Redis"], modified: 1,
    })), suggested: undefined }));
  const first = picker.refresh(true, { source: "codex", session: "a", title: "" });
  await picker.refresh(true, { source: "codex", session: "b", title: "" }, undefined, true);
  await first;
  expect(publish).toHaveBeenLastCalledWith(expect.objectContaining({ selected: "codex/b", match: "terminal" }));
});
