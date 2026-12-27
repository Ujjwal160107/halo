/** On Linux run it under xvfb-run, so no window appears on your desktop. Uses HALO_VSCODE when set, otherwise downloads the current VS Code. */
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runTests } from "@vscode/test-electron";

const dir = await mkdtemp(join(tmpdir(), "halo-"));
await mkdir(join(dir, "project"));
// A real Linux profile sits under ~/.config, so the bundled example does too.
const profile = join(dir, ".config", "Code");
delete process.env.ELECTRON_RUN_AS_NODE;
await runTests({
  extensionTestsEnv: { CODEX_HOME: join(dir, "codex"), CLAUDE_CONFIG_DIR: join(dir, "claude") },
  vscodeExecutablePath: process.env.HALO_VSCODE,
  extensionDevelopmentPath: resolve("."),
  extensionTestsPath: resolve("dist/test/suite.js"),
  launchArgs: [join(dir, "project"), `--user-data-dir=${profile}`, `--extensions-dir=${join(dir, "ext")}`, "--disable-extensions", "--disable-workspace-trust", "--password-store=basic", "--disable-gpu", ...(process.platform === "linux" ? ["--ozone-platform=x11"] : [])],
});
