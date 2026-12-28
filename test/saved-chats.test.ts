import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { TopicPicker, discover } from "../src/extension/topic-picker";
import { LiveChats } from "../src/extension/live-chats";

const id = "01234567-1234-1234-1234-012345678901";
const cwd = "/work/app";
const line = (data: unknown) => JSON.stringify(data) + "\n";
const meta = (dir: string) => line({ type: "session_meta", payload: { id, cwd: dir } });
const codex = (text: string) => line({ type: "response_item", payload: {
  type: "message", role: "user", content: [{ type: "input_text", text }],
} });
const claude = (content: string) => line({ type: "user", sessionId: id, cwd, message: { content } });

it("follows appends and switches between actual saved logs without sharing titles or crossing projects", async () => {
  const root = await mkdtemp(join(tmpdir(), "halo-saved-"));
  vi.stubEnv("CODEX_HOME", root);
  vi.stubEnv("CLAUDE_CONFIG_DIR", root);
  const changed = vi.fn();
  const live = new LiveChats(cwd, changed);
  try {
    const folder = join(root, "sessions", "2026", "03", "05");
    const project = join(root, "projects", "-work-app-src");
    await mkdir(folder, { recursive: true });
    await mkdir(project, { recursive: true });
    const rollout = join(folder, "rollout-2026-03-05T01-00-00-" + id + ".jsonl");
    const log = join(project, id + ".jsonl");
    await writeFile(rollout, meta(cwd) + codex("## Open tabs\nDocker\n## My request for Codex:\nExplain Redis"));
    await writeFile(log, line({ type: "custom-title", sessionId: id, customTitle: "Synthetic private title" }) + claude("unknown concept"));
    live.start(true);
    const publish = vi.fn();
    const picker = new TopicPicker(cwd, () => true, () => undefined, () => "english", publish);
    const focus = { source: "claude" as const, title: "Synthetic private title" };
    await picker.refresh(true, focus);
    const latest = () => publish.mock.calls.at(-1)![0];
    expect(latest()).toMatchObject({ selected: "claude/" + id, match: "title" });
    expect(JSON.stringify(latest())).not.toContain(focus.title);
    await appendFile(log, claude("Explain deadlocks"));
    await vi.waitFor(() => expect(changed).toHaveBeenCalled(), { timeout: 3000 });
    await picker.refresh(true, focus, undefined, true);
    expect(latest().chats.find((c: {source: string}) => c.source === "claude").labels).toEqual(["Deadlocks"]);
    await picker.select("codex/" + id);
    await appendFile(rollout, codex("JWT"));
    await picker.refresh(true, focus, undefined, true);
    expect(latest()).toMatchObject({ selected: "codex/" + id, match: "chosen" });
    expect(latest().chats.find((c: {source: string}) => c.source === "codex").labels).toEqual(["JWT", "Redis"]);
    await writeFile(rollout, meta("/work/other") + codex("JWT"));
    expect((await discover(cwd, false)).chats).toEqual([]);
  } finally {
    live.dispose();
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  }
});

it("keeps the latest question in bounded context while omitting injected editor data and tool output", async () => {
  const { codexTranscript } = await import("../src/extension/codex-chats");
  const { excerpt } = await import("../src/app/chat-turns");
  const log = codex("<environment_context>Git</environment_context>") +
    codex("## Open tabs\nPython\n## My request for Codex:\nWhy use Redis?\nAPI_KEY=made-up\n/home/test/private-file") +
    line({ type: "response_item", payload: { type: "function_call_output", output: "tool-only" } }) +
    line({ type: "response_item", payload: { type: "message", role: "assistant", phase: "final_answer",
      content: [{ type: "output_text", text: "A long answer. ".repeat(500) + "Cache expiry." }] } });
  const text = excerpt(codexTranscript(log).turns);
  expect(text.length).toBeLessThanOrEqual(1200);
  expect(text).toContain("Learner: Why use Redis?");
  expect(text).toContain("Cache expiry.");
  expect(text).not.toMatch(/Python|Git|made-up|private-file|tool-only/);
});
