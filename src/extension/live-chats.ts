import { watch, type FSWatcher } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Watch only while visible. A slow fallback catches missing directories and dropped OS events. */
export class LiveChats {
  private watchers: FSWatcher[] = [];
  private timer?: NodeJS.Timeout;
  private fallback?: NodeJS.Timeout;

  constructor(private project: string, private refresh: () => void) {}

  start(claude: boolean) {
    this.dispose();
    const paths = [join(process.env.CODEX_HOME || join(homedir(), ".codex"), "sessions")];
    if (claude) paths.push(join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
      "projects", this.project.replace(/[^a-zA-Z0-9]/g, "-")));
    for (const path of paths) {
      try {
        const watcher = watch(path, { recursive: true }, (_, name) => {
          if (!name || name.endsWith(".jsonl")) this.changed();
        });
        watcher.on("error", () => watcher.close());
        this.watchers.push(watcher);
      } catch { /* The first session may not exist yet. */ }
    }
    this.fallback = setInterval(() => {
      if (this.watchers.length < paths.length) this.start(claude);
      this.refresh();
    }, this.watchers.length < paths.length ? 4000 : 30000);
  }

  changed() {
    if (!this.fallback || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.refresh();
    }, 700);
  }

  dispose() {
    for (const watcher of this.watchers) watcher.close();
    this.watchers = [];
    clearInterval(this.fallback);
    clearTimeout(this.timer);
    this.timer = this.fallback = undefined;
  }
}
