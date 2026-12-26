import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ChatSource } from "../shared/view";

/** Only process IDs are requested. Command lines and environment variables may contain secrets. */
export function ancestry(pid: number, table: string) {
  const parents = new Map<number, number>();
  for (const line of table.trim().split("\n")) {
    const [child, parent] = line.trim().split(/\s+/).map(Number);
    if (child && parent) parents.set(child, parent);
  }
  const chain = new Set<number>();
  while (pid > 1 && !chain.has(pid)) {
    chain.add(pid);
    pid = parents.get(pid) ?? 0;
  }
  return chain;
}

export class TerminalSessions {
  private links = new Map<number, { source: ChatSource; id: string; pid: number }>();

  async observe(source: ChatSource, id: string, pid: number, terminals: PromiseLike<number | undefined>[]) {
    if (!terminals.length || process.platform === "win32") return;
    const { stdout } = await promisify(execFile)("ps", ["-A", "-o", "pid=,ppid="], { timeout: 1200 });
    const chain = ancestry(pid, stdout);
    for (const shell of await Promise.all(terminals)) {
      if (shell && chain.has(shell)) this.links.set(shell, { source, id, pid });
    }
  }

  async lookup(shell: number) {
    const match = this.links.get(shell);
    if (!match) return;
    try { process.kill(match.pid, 0); return match; }
    catch { this.links.delete(shell); return; }
  }

  forget(shell: number) { this.links.delete(shell); }
}
