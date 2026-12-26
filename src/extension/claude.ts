import { watch, type FSWatcher } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, isAbsolute } from "node:path";
import { addHooks, hasHooks, hookCommand, parseEvent, removeHooks, type HookEvent } from "./claude-hooks";

const OLD = 10 * 60_000;
/** Claude Code says nothing when the user interrupts it, so silence has to count as finished. */
const QUIET = 2 * 60_000;

export interface AgentEvents {
  session?(id: string, pid: number): void;
  working(): void;
  idle(): void;
  /** `written` holds everything the agent wrote, by file path. */
  finished(message: string, written: Map<string, string[]>): void;
}

/** Listens to CLI sessions working in this project, through hooks the learner agreed to. */
export class AgentLink {
  private readonly command: string;
  private readonly settings: string;
  private readonly sessions = new Map<string, Map<string, string[]>>();
  private watcher?: FSWatcher;
  private quiet?: NodeJS.Timeout;
  private reading: Promise<void> = Promise.resolve();

  constructor(
    private readonly inbox: string,
    private readonly project: string,
    private readonly events: AgentEvents,
    private readonly codex = false,
  ) {
    this.command = hookCommand(inbox);
    this.settings = codex ? join(project, ".codex", "hooks.json") : join(project, ".claude", "settings.local.json");
  }

  async connected(): Promise<boolean> {
    const settings = await this.readSettings();
    return hasHooks(settings, this.command) || (!this.codex && hasHooks(settings, hookCommand(this.inbox, true)));
  }

  async connect(): Promise<void> {
    const previous = await this.readSettings();
    const next = addHooks(removeHooks(previous, hookCommand(this.inbox, true)), this.command, this.codex);
    await mkdir(dirname(this.settings), { recursive: true });
    await writeFile(this.settings, next);
    await this.listen();
  }

  async disconnect(): Promise<void> {
    this.dispose();
    if (await this.connected()) await writeFile(this.settings, removeHooks(removeHooks(await this.readSettings(), this.command), hookCommand(this.inbox, true)));
  }

  async listen(): Promise<void> {
    if (this.watcher) return;
    await mkdir(this.inbox, { recursive: true, mode: 0o700 });
    this.watcher = watch(this.inbox, () => this.check());
    this.check();
  }

  dispose(): void {
    this.watcher?.close();
    this.watcher = undefined;
    clearTimeout(this.quiet);
    this.sessions.clear();
  }

  private readSettings(): Promise<string> {
    return readFile(this.settings, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    });
  }

  /** One pass at a time, so an edit is never handled after the stop that followed it. */
  private check(): void {
    this.reading = this.reading.then(() => this.readInbox()).catch(() => undefined);
  }

  private async readInbox(): Promise<void> {
    const files = await Promise.all(
      (await readdir(this.inbox)).map(async (name) => {
        const path = join(this.inbox, name);
        return { path, at: await stat(path).then((s) => s.mtimeMs, () => 0) };
      }),
    );
    for (const { path, at } of files.sort((a, b) => a.at - b.at)) {
      // Left behind while no window was open for that project.
      if (Date.now() - at > OLD) await rm(path, { force: true });
      else if (path.endsWith(".json")) {
        const event = parseEvent(await readFile(path, "utf8").catch(() => ""));
        // Every VS Code window shares this folder. Leave events for the window they belong to.
        if (event && !this.isOurs(event)) continue;
        await rm(path, { force: true });
        if (event && this.watcher) {
          const pid = /\d+-\d+-(\d+)\.json$/.exec(path)?.[1];
          if (pid) this.events.session?.(event.session, Number(pid));
          this.handle(event);
        }
      }
    }
  }

  private isOurs(event: HookEvent): boolean {
    return this.sessions.has(event.session) || inside(this.project, event.cwd) || (event.kind === "edit" && inside(this.project, event.file));
  }

  private handle(event: HookEvent): void {
    if (event.kind === "start") return;
    clearTimeout(this.quiet);
    const written = this.sessions.get(event.session) ?? new Map<string, string[]>();
    if (event.kind === "stop") {
      this.sessions.delete(event.session);
      return this.events.finished(event.message, written);
    }
    for (const edit of event.kind === "patch" ? event.edits : [event]) {
      written.set(edit.file, [...(written.get(edit.file) ?? []), edit.written]);
    }
    this.sessions.set(event.session, written);
    this.events.working();
    this.quiet = setTimeout(() => this.events.idle(), QUIET);
  }
}

export function inside(folder: string, path: string): boolean {
  const from = relative(folder, path);
  return !from.startsWith("..") && !isAbsolute(from);
}
