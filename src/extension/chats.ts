import { lstat, open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { chatTopics } from "../app/chat-topics";

interface Chat {
  id: string;
  title: string;
  labels: string[];
  modified: number;
}

// Claude logs include tool output and can be very large. Bound both memory and disk reads.
export async function recentChats(project: string, config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), samples?: Map<string, string>) {
  const dir = join(config, "projects", project.replace(/[^a-zA-Z0-9]/g, "-"));
  const files = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const candidates = await Promise.all(files.filter(f => f.isFile() && /^[a-f0-9-]{36}\.jsonl$/i.test(f.name)).map(async f => {
    const path = join(dir, f.name);
    return { path, id: f.name.slice(0, -6), modified: await lstat(path).then(s => s.mtimeMs, () => 0) };
  }));
  const chats: Chat[] = [];
  for (const { path, id, modified } of candidates.sort((a,b) => b.modified - a.modified).slice(0, 10)) {
    const file = await open(path, "r").catch(() => undefined);
    if (!file) continue;
    try {
      const { size } = await file.stat();
      const length = Math.min(size, 1024 * 1024);
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, size - length);
      // Keep the original request as a fallback when tools fill the tail.
      const head = Buffer.alloc(Math.min(size - length, 64 * 1024));
      if (head.length) await file.read(head, 0, head.length, 0);
      const input = head.toString("utf8") + "\n" + buffer.toString("utf8", 0, bytesRead);
      const { title, labels } = chatTopics(input, project, id, samples && (text => { if (text) samples.set("claude/" + id, text); }));
      if (labels.length || samples?.has("claude/" + id)) chats.push({ id, modified, title, labels });
    } catch { /* A chat can disappear while Claude rotates its logs. */ }
    finally { await file.close(); }
  }
  return chats;
}

/** Keep transcript titles local to the host. A matching label is a hint, never a session identifier. */
export async function topicChoices(project: string, activeTitle: string, samples?: Map<string, string>) {
  const chats = await recentChats(project, undefined, samples);
  const matches = chats.filter(c => activeTitle && c.title === activeTitle);
  return {
    suggestedId: matches.length === 1 ? matches[0]!.id : undefined,
    chats: chats.map(({ id, modified, labels }) => ({ id, modified, labels })),
  };
}
