import { rankTopics } from "../src/app/topic-keywords";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { codexChoices, codexTranscript } from "../src/extension/codex-chats";

const message = (role: string, text: string, phase?: string) => JSON.stringify({
  type: "response_item", payload: { type: "message", role, phase,
    content: [{ type: role === "assistant" ? "output_text" : "input_text", text }] },
});

it("reads visible GPT turns without tool output, developer prompts or progress messages", () => {
  const log = [
    message("user", "GPT"), message("developer", "Python"), message("assistant", "Docker", "commentary"),
    message("assistant", "Redis", "final_answer"), message("user", "<environment_context>Git"),
    JSON.stringify({ type: "response_item", payload: { type: "function_call_output", output: "JWT" } }),
    "partial",
  ].join("\n");
  expect(rankTopics(codexTranscript(log).turns)).toEqual(["Redis", "Language models"]);
});

it("offers a topic before the first GPT response, only for the matching working directory", async () => {
  const home = await mkdtemp(join(tmpdir(), "halo-codex-"));
  try {
    const dir = join(home, "sessions", "2026", "12", "26");
    await mkdir(dir, { recursive: true });
    const id = "01234567-1234-1234-1234-012345678901";
    const meta = JSON.stringify({ type: "session_meta", payload: { id, cwd: "/project" } });
    await writeFile(join(dir, "rollout-2026-12-26-" + id + ".jsonl"), meta + "\n" + message("user", "Explain OAuth"));
    expect((await codexChoices("/project", home)).chats[0]?.labels).toEqual(["OAuth"]);
    await writeFile(join(home, "session_index.jsonl"), JSON.stringify({ id, thread_name: "Login" }));
    expect((await codexChoices("/project", home, "Login")).suggestedId).toBe(id);
    expect((await codexChoices("/project", home, "Unknown")).suggestedId).toBeUndefined();
    expect((await codexChoices("/other", home)).chats).toEqual([]);
  } finally { await rm(home, { recursive: true, force: true }); }
});

it("includes a focused older terminal even after the recent list fills", async () => {
  const home = await mkdtemp(join(tmpdir(), "halo-terminal-"));
  try {
    const dir = join(home, "sessions", "2026", "12", "26");
    await mkdir(dir, { recursive: true });
    const session = "01234567-1234-1234-1234-012345678900";
    for (let i = 0; i <= 10; i++) {
      const id = session.slice(0, -2) + String(i).padStart(2, "0");
      const meta = JSON.stringify({ type: "session_meta", payload: { id, cwd: "/project" } });
      await writeFile(join(dir, "rollout-2026-12-26-" + id + ".jsonl"), meta + "\n" + message("user", "JWT"));
    }
    const result = await codexChoices("/project", home, "", undefined, session);
    expect(result.chats).toHaveLength(10);
    expect(result.chats.map(c => c.id)).toContain(session);
  } finally { await rm(home, { recursive: true, force: true }); }
});
