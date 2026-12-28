import { readdirSync } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { excerpt, prose, type ChatTurn } from "../app/chat-turns";
import { rankTopics } from "../app/topic-keywords";
import { inside } from "./claude";
import { matchesTab, readTranscript, timeOf, withoutInjected, type Transcript } from "./transcript";

const MAX_READ = 40;
const MAX_CHATS = 10;

const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");

/** The project's own folder comes first even before it exists. Others may be siblings: only the log's `cwd` tells. */
export function claudeFolders(project: string, config = claudeHome()): string[] {
  const root = join(config, "projects");
  const own = project.replace(/[^a-zA-Z0-9]/g, "-");
  let names: string[] = [];
  try { names = readdirSync(root); } catch { /* No Claude chats yet. */ }
  return [own, ...names.filter((name) => name.startsWith(own + "-"))].map((name) => join(root, name));
}

/** Only what the two sides said to each other. What Claude says on its way to a tool call is progress, not an answer. */
export function claudeTranscript(log: string, project: string, id: string): Transcript {
  const turns: ChatTurn[] = [];
  const titles: Record<string, string> = {};
  for (const line of log.split("\n")) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event?.type === "summary" && typeof event.summary === "string") titles.summary = event.summary;
    if (event?.sessionId !== id || event.isSidechain || event.isMeta || event.isCompactSummary || event.isApiErrorMessage) continue;
    if (event.type === "custom-title") titles.custom = event.customTitle;
    if (event.type === "ai-title") titles.ai = event.aiTitle;
    if (event.type === "last-prompt") titles.prompt = event.lastPrompt;
    if (!["assistant", "user"].includes(event.type) || typeof event.cwd !== "string" || !inside(project, event.cwd)) continue;
    const who = event.type === "user" ? "learner" : "agent";
    const body = event.message?.content;
    const blocks: any[] = Array.isArray(body) ? body : [{ type: "text", text: body }];
    const last = turns.at(-1);
    if (who === "agent" && (event.message?.stop_reason === "tool_use" || blocks.some((b) => b?.type === "tool_use"))) {
      if (last?.who === "agent") turns.pop();
      continue;
    }
    const said = blocks.filter((b) => b?.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n");
    const text = prose(who === "learner" ? withoutInjected(said) : said);
    if (!text) continue;
    if (who === "agent" && last?.who === "agent") last.text = prose(last.text + "\n" + text);
    else turns.push({ who, text, at: timeOf(event) });
  }
  const title = [titles.custom, titles.ai, titles.prompt, titles.summary, turns.find((t) => t.who === "learner")?.text];
  return { turns, title: title.find((t) => typeof t === "string" && t.trim()) ?? "" };
}

async function readChats(project: string, config = claudeHome(), samples?: Map<string, string>, session?: string) {
  const found = await Promise.all(claudeFolders(project, config).map(async (dir) => {
    if (!(await lstat(dir).catch(() => undefined))?.isDirectory()) return [];
    const files = await readdir(dir, { withFileTypes: true }).catch(() => []);
    return Promise.all(files.filter((f) => f.isFile() && /^[a-f0-9-]{36}\.jsonl$/i.test(f.name)).map(async (f) => {
      const path = join(dir, f.name);
      return { path, id: f.name.slice(0, -6), written: await lstat(path).then((s) => s.mtimeMs, () => 0) };
    }));
  }));
  const chats: { id: string; title: string; labels: string[]; modified: number }[] = [];
  for (const { path, id } of found.flat().sort((a, b) => Number(b.id === session) - Number(a.id === session) || b.written - a.written).slice(0, MAX_READ)) {
    const chat = await readTranscript(path, project, (log) => claudeTranscript(log, project, id));
    // A chat without known keywords is still the current one. Hiding it would show an older chat in its place.
    if (!chat?.turns.length) continue;
    const text = samples && excerpt(chat.turns);
    if (text) samples.set("claude/" + id, text);
    chats.push({ id, title: chat.title, labels: rankTopics(chat.turns), modified: chat.modified });
    if (chats.length === MAX_CHATS) break;
  }
  return chats.sort((a, b) => b.modified - a.modified);
}

export async function recentChats(project: string, config = claudeHome()) {
  return (await readChats(project, config)).map(({ id, modified, labels }) => ({ id, modified, labels }));
}

/** Keep transcript titles local to the host. A matching label is a hint, never a session identifier. */
export async function topicChoices(project: string, activeTitle: string, samples?: Map<string, string>, session?: string) {
  const chats = await readChats(project, undefined, samples, session);
  const matches = chats.filter((c) => matchesTab(activeTitle, c.title));
  return {
    suggestedId: matches.length === 1 ? matches[0]!.id : undefined,
    chats: chats.map(({ id, modified, labels }) => ({ id, modified, labels })),
  };
}
