import { watch, type FSWatcher } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { claudeFolders } from "./chats";

/** Watch only while visible. A slow fallback catches missing directories and dropped OS events. */
export class LiveChats {
  private watchers: FSWatcher[] = [];
  private timer?: NodeJS.Timeout;
  private fallback?: NodeJS.Timeout;

  constructor(private project: string, private refresh: () => void) {}

  start(claude: boolean) {
    this.dispose();
    const paths = [join(process.env.CODEX_HOME || join(homedir(), ".codex"), "sessions")];
    if (claude) paths.push(...claudeFolders(this.project));
    for (const path of paths) {
      try {
        const watcher = watch(path, { recursive: true }, (_, name) => {
          if (!name || name.endsWith(".jsonl")) this.changed();
        });
        watcher.on("error", () => {
          watcher.close();
          this.watchers = this.watchers.filter(w => w !== watcher);
          this.changed();
        });
        this.watchers.push(watcher);
      } catch { /* The first session may not exist yet. */ }
    }
    this.fallback = setInterval(() => {
      if (this.watchers.length < paths.length || (claude && claudeFolders(this.project).length !== paths.length - 1)) this.start(claude);
      this.refresh();
    }, this.watchers.length < paths.length ? 2000 : 5000);
  }

  changed() {
    if (!this.fallback || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.refresh();
    }, 350);
  }

  dispose() {
    for (const watcher of this.watchers) watcher.close();
    this.watchers = [];
    clearInterval(this.fallback);
    clearTimeout(this.timer);
    this.timer = this.fallback = undefined;
  }
}
