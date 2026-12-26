/** Runs inside a real VS Code window. See scripts/test-vscode.mjs. */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as vscode from "vscode";
import type { HaloApi } from "../../src/extension/extension";

async function until<T>(what: string, check: () => T | undefined | false): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const value = check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** VS Code needs a moment after opening a folder before it reports changes made by other programs. */
async function watcherReady(root: string): Promise<void> {
  let ready = false;
  const watcher = vscode.workspace.createFileSystemWatcher("**/canary.txt");
  watcher.onDidCreate(() => (ready = true));
  watcher.onDidChange(() => (ready = true));
  for (let i = 0; i < 40 && !ready; i++) {
    await writeFile(join(root, "canary.txt"), String(i));
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  watcher.dispose();
  assert.ok(ready, "the file watcher never started");
}

export async function run(): Promise<void> {
  const extension = vscode.extensions.getExtension<HaloApi>("doublepacketmaggi.halo-mentor")!;
  const halo = await extension.activate();
  const lesson = () => halo.state()?.lesson;
  const root = vscode.workspace.workspaceFolders![0]!.uri.fsPath;
  const orders = await readFile(join(extension.extensionPath, "examples/chai-store/src/services/orders.ts"), "utf8");
  assert.equal(lesson(), undefined);
  await watcherReady(root);

  // An agent writes files without ever opening them in the editor.
  await mkdir(join(root, "src"), { recursive: true });
  await writeFile(join(root, "src/orders.ts"), orders);
  const found = await until("a lesson from an external write", lesson);
  assert.match(found.question, /100 orders/);
  assert.equal(found.picture, undefined, "the picture must not give the answer away");

  await mkdir(join(root, "node_modules/x"), { recursive: true });
  await writeFile(join(root, "node_modules/x/index.js"), "function f() { try { a() } catch {} }");
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal(halo.state()!.waiting, 0, "node_modules must be ignored");

  await vscode.commands.executeCommand("halo.open");
  await until("the file to open", () => vscode.window.visibleTextEditors.some((e) => e.document.uri.path.endsWith("/src/orders.ts")));

  await halo.send({ type: "answer", text: "pehle ek, phir har order ke liye ek, toh 101" });
  assert.match(lesson()!.turns[1]!.text, /^Bilkul sahi/);
  assert.ok(lesson()!.picture);

  await halo.send({ type: "sandbox" });
  const editor = vscode.window.activeTextEditor!;
  assert.ok(editor.document.getText().startsWith("// @ts-nocheck"));
  assert.ok(!editor.document.uri.fsPath.startsWith(root), "the sandbox must be outside the project");
  assert.match(editor.document.lineAt(editor.selection.active.line).text, /findUnique/);

  const text = editor.document.getText();
  const from = text.indexOf("  for (");
  const to = text.indexOf("  return rows");
  await editor.edit((edit) =>
    edit.replace(
      new vscode.Range(editor.document.positionAt(from), editor.document.positionAt(to)),
      "  const customers = await db.customer.findMany({ where: { id: { in: orders.map((o) => o.customerId) } } });\n",
    ),
  );
  await editor.document.save();
  await until("the fix to be accepted", () => lesson()!.challenge!.status === "fixed");
  assert.equal(await readFile(join(root, "src/orders.ts"), "utf8"), orders, "the project must not change");

  await halo.send({ type: "next" });
  assert.equal(lesson(), undefined);
  assert.deepEqual(halo.state()!.progress, [{ title: "N+1 query", status: "practised" }]);

  await vscode.commands.executeCommand("halo.openExample");
  assert.match(lesson()!.file, /chai-store/);
  await until("the other example lessons", () => halo.state()!.waiting === 3);
  console.log("HALO_SUITE_PASSED");
}
