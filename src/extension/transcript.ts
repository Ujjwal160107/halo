import { open } from "node:fs/promises";
import { lastActive, type ChatTurn } from "../app/chat-turns";

export interface Transcript {
  turns: ChatTurn[];
  title: string;
}

const MiB = 1024 * 1024;
const HEAD = 64 * 1024;
const MAX_CACHED = 64;
const cache = new Map<string, { stamp: string; chat: Transcript & { modified: number } }>();

/**
 * Reads the end of a log, and more of it when tool output fills that end. The start comes along for the
 * original request and early titles. Unchanged files are not read again, since every saved line triggers a scan.
 */
export async function readTranscript(path: string, project: string, parse: (log: string) => Transcript) {
  const key = project + "\0" + path;
  const file = await open(path, "r").catch(() => undefined);
  if (!file) return;
  try {
    const { size, mtimeMs, ctimeMs, ino } = await file.stat();
    const stamp = `${ino}:${size}:${mtimeMs}:${ctimeMs}`;
    const known = cache.get(key);
    if (known?.stamp === stamp) return known.chat;
    const read = async (from: number, length: number) => {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, from);
      return buffer.toString("utf8", 0, bytesRead);
    };
    let start = size;
    let tail = "";
    for (const limit of [MiB, 8 * MiB]) {
      start = Math.max(0, size - limit);
      tail = await read(start, size - start);
      if (!start || parse(tail).turns.some((t) => t.who === "learner")) break;
    }
    const found = parse(start ? (await read(0, Math.min(start, HEAD))) + "\n" + tail : tail);
    const chat = { ...found, modified: lastActive(found.turns) ?? mtimeMs };
    if (cache.get(key) !== known) return chat;
    cache.delete(key);
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
    cache.set(key, { stamp, chat });
    return chat;
  } catch {
    return; // A chat can disappear while its agent rotates the logs.
  } finally { await file.close(); }
}

export function timeOf(event: { timestamp?: unknown }): number | undefined {
  const at = typeof event.timestamp === "string" ? Date.parse(event.timestamp) : NaN;
  return Number.isNaN(at) ? undefined : at;
}

/** Claude Code shortens a tab's label to 24 characters and an ellipsis, and pads it when two would look the same. */
export function matchesTab(label: string, title: string): boolean {
  const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
  const [shown, full] = [tidy(label), tidy(title)];
  if (!shown || !full) return false;
  if (!shown.endsWith("…")) return shown === full;
  const start = shown.slice(0, -1);
  return !!start && full.startsWith(start);
}

/** Text the agent's own tools put into a message: reminders, editor context, command output. */
export function withoutInjected(text: string): string {
  return text
    .replace(/<command-args>([\s\S]*?)<\/command-args>/g, "\n$1\n")
    .replace(/<([a-z][a-z0-9]*(?:[_-][a-z0-9]+)+)\b[^>]*>[\s\S]*?(?:<\/\1>|$)/g, "\n")
    .replace(/\[Request interrupted by user[^\]]*\]/g, "")
    .trim();
}
