import { open, readdir, lstat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { excerpt, prose, type ChatTurn } from "../app/chat-turns";
import { rankTopics } from "../app/topic-keywords";
import { inside } from "./claude";
import { matchesTab, readTranscript, timeOf, withoutInjected, type Transcript } from "./transcript";

/** The editor puts open files and selections above the request itself. */
const REQUEST = /^## My request(?: for Codex)?:/m;
const INJECTED = /^(# AGENTS\.md instructions|<INSTRUCTIONS>|<skill>|<permissions instructions>|Context handoff|\[Historical user;)/;

function learnerText(block: string): string {
  if (INJECTED.test(block.trim())) return "";
  const request = REQUEST.exec(block);
  return withoutInjected(request ? block.slice(request.index + request[0].length) : block);
}

/**
 * Visible messages only. The rollout also contains system prompts, commands, reasoning and tool results,
 * none of which are chat topics. Older versions do not mark progress messages, but a tool call follows them.
 */
export function codexTranscript(log: string): Transcript {
  const turns: ChatTurn[] = [];
  let final = false;
  // Some rollouts retain only the event stream. Full logs duplicate these messages as response items.
  const events: ChatTurn[] = [];
  for (const line of log.split("\n")) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    const p = event?.payload;
    if (event?.type === "event_msg" && typeof p?.message === "string") {
      const learner = p.type === "user_message";
      if (learner || (p.type === "agent_message" && (!p.phase || p.phase === "final_answer"))) {
        const text = prose(learner ? learnerText(p.message) : p.message);
        if (text) events.push({ who: learner ? "learner" : "agent", text, at: timeOf(event) });
      }
    }
    if (event?.type !== "response_item" || !p) continue;
    const last = turns.at(-1);
    if (typeof p.type === "string" && p.type.endsWith("_call")) {
      if (last?.who === "agent" && !final) turns.pop();
      continue;
    }
    if (p.type !== "message" || !Array.isArray(p.content)) continue;
    const learner = p.role === "user";
    if (!learner && !(p.role === "assistant" && (!p.phase || p.phase === "final_answer"))) continue;
    const type = learner ? "input_text" : "output_text";
    const text = prose(p.content.filter((b: any) => b?.type === type && typeof b.text === "string")
      .map((b: { text: string }) => (learner ? learnerText(b.text) : b.text)).join("\n"));
    if (!text) continue;
    final = p.phase === "final_answer";
    if (!learner && last?.who === "agent") last.text = prose(last.text + "\n" + text);
    else turns.push({ who: learner ? "learner" : "agent", text, at: timeOf(event) });
  }
  return { turns: turns.length ? turns : events, title: "" };
}

const MAX_LISTED = 5000;
const MAX_CHECKED = 500;
const MAX_CHATS = 10;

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
    const matches = [...names].filter(([, name]) => typeof name === "string" && matchesTab(title, name));
    return matches.length === 1 ? matches[0]![0] : undefined;
  } finally { await file.close(); }
}

/** Where each rollout was started. It never changes, so one read per file is enough. */
const origins = new Map<string, { stamp: string; origin?: { id: string; cwd: string } }>();

async function originOf(path: string, stamp: string) {
  const known = origins.get(path);
  if (known?.stamp === stamp) return known.origin;
  const file = await open(path, "r").catch(() => undefined);
  if (!file) return;
  try {
    // The first line carries the base instructions and tools, so it can be long.
    for (const length of [64 * 1024, 1024 * 1024]) {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, 0);
      const text = buffer.toString("utf8", 0, bytesRead);
      const end = text.indexOf("\n");
      if (end < 0 && bytesRead === length) continue;
      const meta = JSON.parse(end < 0 ? text : text.slice(0, end));
      const { id, cwd, source, thread_source } = meta?.payload ?? {};
      // An agent's own helpers save rollouts too. Nobody is talking to those.
      const helper = !!source?.subagent || source === "subagent" || thread_source === "subagent" || !!thread_source?.subagent;
      const valid = meta?.type === "session_meta" && typeof cwd === "string" && typeof id === "string" && path.endsWith("-" + id + ".jsonl");
      const origin = valid && !helper ? { id, cwd } : undefined;
      if (origins.size >= MAX_LISTED) origins.delete(origins.keys().next().value!);
      origins.set(path, { stamp, origin });
      return origin;
    }
  } catch { /* Still being written: look again next time. */ }
  finally { await file.close(); }
}

/** Newest writes first. A resumed chat keeps the file, and the date in its name, from the day it began. */
async function latestRollouts(home: string, session?: string) {
  const paths: string[] = [];
  for await (const path of rollouts(join(home, "sessions"))) if (paths.push(path) >= MAX_LISTED) break;
  const files = await Promise.all(paths.map(async (path) => {
    const info = await lstat(path).catch(() => undefined);
    return { path, written: info?.mtimeMs ?? 0, stamp: info?.isFile() ? [info.ino, info.size, info.ctimeMs].join(":") : "" };
  }));
  const focused = (path: string) => Number(!!session && path.endsWith("-" + session + ".jsonl"));
  return files.sort((a, b) => focused(b.path) - focused(a.path) || b.written - a.written).slice(0, MAX_CHECKED);
}

export async function codexChoices(project: string, home = process.env.CODEX_HOME || join(homedir(), ".codex"), title = "", samples?: Map<string, string>, session?: string) {
  const chats: { id: string; modified: number; labels: string[] }[] = [];
  for (const { path, stamp } of await latestRollouts(home, session)) {
    if (!stamp) continue;
    if (chats.length >= MAX_CHATS) break;
    const origin = await originOf(path, stamp);
    if (!origin || !inside(project, origin.cwd)) continue;
    const chat = await readTranscript(path, project, codexTranscript);
    if (!chat?.turns.length) continue;
    const text = samples && excerpt(chat.turns);
    if (text) samples.set("codex/" + origin.id, text);
    chats.push({ id: origin.id, modified: chat.modified, labels: rankTopics(chat.turns) });
  }
  const suggestedId = title ? await matchingTitle(home, title, new Set(chats.map((c) => c.id))).catch(() => undefined) : undefined;
  return { chats: chats.sort((a, b) => b.modified - a.modified), suggestedId };
}
