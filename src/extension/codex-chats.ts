import { open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { excerpt, rankTopics } from "../app/chat-topics";

// Read visible conversation messages only. The rollout also contains system
// prompts, commands, reasoning, and tool results, none of which are chat topics.
export function codexTopics(input: string, capture?: (text: string) => void) {
  const turns: string[] = [];
  for (const line of input.split("\n")) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    const p = event?.payload;
    if (event?.type !== "response_item" || p?.type !== "message" || !Array.isArray(p.content)) continue;
    if (p.role !== "user" && !(p.role === "assistant" && (!p.phase || p.phase === "final_answer"))) continue;
    const type = p.role === "user" ? "input_text" : "output_text";
    const text = p.content.filter((b: any) => b?.type === type && typeof b.text === "string")
      .map((b: { text: string }) => b.text).join(" ").trim();
    if (text && !/^(<environment_context>|<permissions instructions>|Context handoff|\[Historical user;)/.test(text)) {
      turns.push(text.slice(-4000));
    }
  }
  if (capture) capture(excerpt(turns));
  return rankTopics(turns);
}

async function* rollouts(dir: string, depth = 0): AsyncGenerator<string> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries.sort((a, b) => b.name.localeCompare(a.name))) {
    if (depth < 3 && entry.isDirectory() && (depth ? /^\d{2}$/ : /^\d{4}$/).test(entry.name)) {
      yield* rollouts(join(dir, entry.name), depth + 1);
    } else if (depth === 3 && entry.isFile() && /^rollout-.*-[a-f0-9-]{36}\.jsonl$/i.test(entry.name)) {
      yield join(dir, entry.name);
    }
  }
}

async function matchingTitle(home: string, title: string, ids: Set<string>) {
  const file = await open(join(home, "session_index.jsonl"), "r").catch(() => undefined);
  if (!file) return;
  try {
    const { size } = await file.stat();
    const buffer = Buffer.alloc(Math.min(size, 512 * 1024));
    const { bytesRead } = await file.read(buffer, 0, buffer.length, size - buffer.length);
    const names = new Map<string, string>();
    for (const line of buffer.toString("utf8", 0, bytesRead).split("\n")) {
      try {
        const record = JSON.parse(line);
        if (ids.has(record?.id)) names.set(record.id, record.thread_name);
      } catch { /* Partial line. */ }
    }
    const matches = [...names].filter(([, name]) => name === title);
    return matches.length === 1 ? matches[0]![0] : undefined;
  } finally { await file.close(); }
}

export async function codexChoices(project: string, home = process.env.CODEX_HOME || join(homedir(), ".codex"), title = "", samples?: Map<string, string>) {
  const chats: { id: string; modified: number; labels: string[] }[] = [];
  let inspected = 0;
  for await (const path of rollouts(join(home, "sessions"))) {
    if (++inspected > 100 || chats.length >= 10) break;
    const file = await open(path, "r").catch(() => undefined);
    if (!file) continue;
    try {
      const head = Buffer.alloc(64 * 1024);
      const { bytesRead } = await file.read(head, 0, head.length, 0);
      const meta = JSON.parse(head.toString("utf8", 0, bytesRead).split("\n", 1)[0]!);
      const id = meta?.payload?.id;
      if (meta?.type !== "session_meta" || meta.payload?.cwd !== project ||
          typeof id !== "string" || !path.endsWith("-" + id + ".jsonl")) continue;
      const { size, mtimeMs } = await file.stat();
      const tail = Buffer.alloc(Math.min(size, 1024 * 1024));
      const read = await file.read(tail, 0, tail.length, size - tail.length);
      const labels = codexTopics(tail.toString("utf8", 0, read.bytesRead), samples && (text => { if (text) samples.set("codex/" + id, text); }));
      if (labels.length || samples?.has("codex/" + id)) chats.push({ id, modified: mtimeMs, labels });
    } catch { /* Skip unreadable or incomplete sessions. */ }
    finally { await file.close(); }
  }
  const suggestedId = title ? await matchingTitle(home, title, new Set(chats.map(c => c.id))).catch(() => undefined) : undefined;
  return { chats: chats.sort((a,b) => b.modified - a.modified), suggestedId };
}
