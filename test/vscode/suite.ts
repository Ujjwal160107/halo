/** Runs inside a real VS Code window. See scripts/test-vscode.mjs. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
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
  assert.equal(halo.state()!.recordingSupported, process.platform !== "win32");
  await watcherReady(root);
  if (process.env.HALO_LATENCY) await measuresLatency(halo, root, Number(process.env.HALO_LATENCY));
  await opensChat(halo, root);

  // An agent writes files without ever opening them in the editor.
  await mkdir(join(root, "src"), { recursive: true });
  await writeFile(join(root, "src/orders.ts"), orders);
  const found = await until("a lesson from an external write", lesson);
  assert.match(found.question, /100 orders/);
  await halo.send({ type: "refreshChats" });
  assert.equal(lesson()?.id, found.id, "chat refresh must preserve the current lesson");
  assert.equal(found.picture, undefined, "the picture must not give the answer away");

  await mkdir(join(root, "node_modules/x"), { recursive: true });
  await writeFile(join(root, "node_modules/x/index.js"), "function f() { try { a() } catch {} }");
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal(halo.state()!.waiting, 0, "node_modules must be ignored");

  await vscode.commands.executeCommand("halo.open");
  await until("the file to open", () => vscode.window.visibleTextEditors.some((e) => e.document.uri.path.endsWith("/src/orders.ts")));

  // The learner opened something else and wants to get back to the lesson's code.
  await vscode.window.showTextDocument(vscode.Uri.file(join(root, "canary.txt")), { preview: false });
  await halo.send({ type: "code" });
  assert.ok(vscode.window.activeTextEditor!.document.uri.path.endsWith("/src/orders.ts"));
  assert.equal(vscode.window.activeTextEditor!.selection.active.line, lesson()!.line - 1);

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

  await leave(halo);
  assert.equal(lesson(), undefined);
  assert.deepEqual(halo.state()!.progress, [{ title: "N+1 query", status: "practised" }]);

  await vscode.commands.executeCommand("halo.openExample");
  assert.match(lesson()!.file, /chai-store/);
  await until("the other example lessons", () => halo.state()!.waiting === 3);

  await halo.send({ type: "answer", text: "101" });
  await halo.send({ type: "sandbox" });
  const copy = vscode.window.activeTextEditor!;
  const original = copy.document.getText();
  const replaceRows = async (rows: string) => {
    const code = original.slice(0, original.indexOf("  const rows:")) + rows + "\n}";
    await copy.edit(edit => edit.replace(new vscode.Range(copy.document.positionAt(0), copy.document.positionAt(copy.document.getText().length)), code));
    await copy.document.save();
  };
  const batch = "const buyers = await db.customer.findMany({where: {id: {in: orders.map(o => o.customerId)}}});";
  await replaceRows(batch + "return [];");
  await until("the simulator to reject empty output", () => lesson()?.challenge?.message?.includes("Do queries"));
  await replaceRows(batch + "return orders.map(o => ({...o, customer: buyers.find(b => b.id === o.customerId)?.name}));");
  await until("the simulated orders to match", () => lesson()?.challenge?.message?.includes("10 aur 100 orders, dono"));
  assert.equal(lesson()?.challenge?.status, "fixed");
  assert.equal(lesson()?.status, "practised");
  const picture = lesson()?.picture;
  assert.ok(picture?.kind === "calls" && picture.originalRows?.some(row => row.repeats));
  assert.ok(picture.rows.every(row => !row.repeats));

  const { progress } = halo.state()!;
  await halo.send({ type: "raceExample" });
  await until("the race lesson", () => /chai-store.*stock\.ts$/.test(lesson()?.file ?? ""));
  assert.equal(halo.state()!.lesson!.asked, true, "an example is a lesson the learner asked for");
  await until("the race code to open", () => vscode.window.activeTextEditor?.document.uri.path.endsWith("/stock.ts"));
  assert.deepEqual(halo.state()!.progress, progress, "the orders exercise keeps its progress");
  assert.equal(lesson()?.picture, undefined, "hide checkout events before answering");
  await halo.send({ type: "answer", text: "2" });
  assert.equal(lesson()?.picture?.kind, "race");
  assert.equal(lesson()?.challenge?.status, "ready");

  await halo.send({ type: "sandbox" });
  const checkout = vscode.window.activeTextEditor!;
  assert.match(checkout.document.uri.path, /stock/);
  const declarations = checkout.document.getText().split("export async function")[0]!;
  const saveCheckout = async (last: string) => {
    const code = declarations + `export async function buyLastItem(id: number) {
  const result = await db.product.updateMany({ where: { id, stock: { gt: 0 } }, data: { stock: { decrement: 1 } } });
  ${last}
}`;
    const all = new vscode.Range(checkout.document.positionAt(0), checkout.document.positionAt(checkout.document.getText().length));
    await checkout.edit(edit => edit.replace(all, code));
    await checkout.document.save();
  };
  await saveCheckout("return true;");
  await until("the simulator to reject a false confirmation", () => lesson()?.challenge?.message?.includes("galat jawab"));
  assert.equal(lesson()?.challenge?.status, "open");
  await saveCheckout("if (result.count === 0) return false;\n  return true;");
  await until("the simulated purchases to be correct", () => lesson()?.challenge?.status === "fixed");
  assert.match(lesson()!.challenge!.message!, /Har item ek hi baar bika/);

  await readsSchema(halo, root);
  await followsClaude(halo, root);
  await asksBeforeCodex(halo, root);
  await followsCodex(halo, root);
  console.log("HALO_SUITE_PASSED");
}

const leave = (halo: HaloApi) => halo.send({ type: "next", id: halo.state()!.lesson!.id });

/** The lesson needs the schema as well as the query, and ends when the schema gains the index. */
async function readsSchema(halo: HaloApi, root: string): Promise<void> {
  const before = halo.state()!;
  assert.ok(before.waiting > 0);
  await Promise.all([1, 2].map(() => halo.send({ type: "next", id: before.lesson!.id })));
  assert.equal(halo.state()!.waiting, before.waiting - 1, "a double click leaves one lesson, not two");
  while (halo.state()!.lesson) await leave(halo);
  const query = join(root, "src/history.ts");
  await writeFile(query, "export const history = (customerId: string) => prisma.order.findMany({ where: { customerId } });\n");
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal(halo.state()!.lesson, undefined, "no index lesson without a schema");

  // Created in the same instant as its folder, as agents do.
  const folder = join(root, "prisma");
  await mkdir(folder);
  const schema = (extra: string) => writeFile(join(folder, "schema.prisma"), `model Order {\n  id String @id\n  customerId String\n${extra}}\n`);
  await schema("");
  const lesson = await until("an index lesson once there is a schema", () => halo.state()!.lesson);
  assert.equal(lesson.title, "Missing index");
  await halo.send({ type: "answer", text: "1000" });
  assert.equal(halo.state()!.lesson!.challenge, undefined);
  await schema("  @@index([customerId])\n");
  await until("the index to count as practice", () => halo.state()!.lesson?.status === "practised");
  await rm(query);
  await rm(folder, { recursive: true });
}

/** Runs the real hook command the way Claude Code does, with the event on stdin. */
async function followsClaude(halo: HaloApi, root: string): Promise<void> {
  await halo.connectClaude();
  assert.equal(halo.state()!.agent, "ready");
  const settings = JSON.parse(await readFile(join(root, ".claude/settings.local.json"), "utf8"));
  const hook = (name: string, event: object) =>
    execFileSync("sh", ["-c", settings.hooks[name][0].hooks[0].command], { input: JSON.stringify({ hook_event_name: name, session_id: "s1", cwd: root, ...event }) });

  while (halo.state()!.lesson) await leave(halo);
  const path = join(root, "src/pay.ts");
  const code = "export async function pay(card) {\n  try {\n    await charge(card);\n  } catch {}\n}\n";
  hook("PostToolUse", { tool_name: "Write", tool_input: { file_path: path, content: code } });
  await writeFile(path, code);
  await until("Halo to notice Claude working", () => halo.state()!.agent === "working");
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(halo.state()!.lesson, undefined, "no lesson while Claude is still working");
  hook("Stop", { last_assistant_message: "Added payments." });
  const lesson = await until("a lesson once Claude stops", () => halo.state()!.lesson);
  assert.equal(lesson.title, "Swallowed error");

  await rm(path);
  await halo.send({ type: "code" }); // Says the file is gone. It must not throw.

  await vscode.commands.executeCommand("halo.disconnectClaude");
  assert.equal(await readFile(join(root, ".claude/settings.local.json"), "utf8"), "{}\n");
  assert.equal(halo.state()!.agent, "off");
}

// Exercise the activity-bar view directly, without running a Halo command.
async function opensChat(halo: HaloApi, root: string): Promise<void> {
  const dir = join(process.env.CODEX_HOME!, "sessions", "2026", "12", "26");
  await mkdir(dir, { recursive: true });
  const save = async (id: string, text: string) => {
    const meta = { type: "session_meta", payload: { id, cwd: root } };
    const prompt = { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text }] } };
    await writeFile(join(dir, "rollout-2026-12-26-" + id + ".jsonl"), JSON.stringify(meta) + "\n" + JSON.stringify(prompt));
  };
  const selected = () => {
    const chat = halo.state()?.chat;
    return chat?.status === "ready" && chat.chats.find(c => c.id === chat.selected)?.labels[0];
  };
  await save("01234567-1234-1234-1234-012345678901", "Explain Redis");
  await vscode.commands.executeCommand("halo.panel.focus");
  await until("automatic topics without Claude connected", () => selected() === "Redis");
  await save("01234567-1234-1234-1234-012345678901", "Explain Docker");
  await until("live chat update with the sidebar still open", () => selected() === "Docker");
  await vscode.commands.executeCommand("workbench.view.explorer");
  await save("01234567-1234-1234-1234-012345678902", "Explain OAuth");
  await vscode.commands.executeCommand("halo.panel.focus");
  await until("newer chat when reopening", () => selected() === "OAuth");
  const chat = halo.state()?.chat;
  assert.ok(chat?.status === "ready" && chat.chats.length === 2);
  await halo.send({ type: "selectChat", id: chat.chats[1]!.id });
  assert.equal(selected(), "Docker");
}

/** The panel's button goes through the same trust check and dialog as the command. */
async function asksBeforeCodex(halo: HaloApi, root: string): Promise<void> {
  const config = join(root, ".codex/hooks.json");
  const window = vscode.window as { showInformationMessage: unknown };
  const show = window.showInformationMessage;
  const trust = Object.getOwnPropertyDescriptor(vscode.workspace, "isTrusted")!;
  let asked: { modal: boolean }[] = [];
  let answer: string | undefined;
  // A test cannot click a native dialog, so it answers in its place.
  window.showInformationMessage = async (_message: string, options?: { modal?: boolean }) => {
    asked.push({ modal: !!options?.modal });
    return answer;
  };
  const press = async () => {
    asked = [];
    await halo.send({ type: "connectCodex" });
    await until("an answer to the Codex button", () => asked.length > 0);
    await new Promise((resolve) => setTimeout(resolve, 200));
  };
  const untouched = async () => {
    assert.equal(halo.state()!.agent, "off");
    await assert.rejects(stat(config), "no hooks without consent");
  };
  try {
    Object.defineProperty(vscode.workspace, "isTrusted", { ...trust, get: () => false });
    answer = "Connect";
    await press();
    assert.deepEqual(asked, [{ modal: false }], "an untrusted project gets a message, not the consent dialog");
    await untouched();
    Object.defineProperty(vscode.workspace, "isTrusted", trust);

    answer = undefined;
    await press();
    assert.deepEqual(asked, [{ modal: true }]);
    await untouched();

    answer = "Connect";
    await press();
    await until("Codex to connect after consent", () => halo.state()!.agent === "ready");
    await stat(config);
  } finally {
    Object.defineProperty(vscode.workspace, "isTrusted", trust);
    window.showInformationMessage = show;
  }
  await vscode.commands.executeCommand("halo.disconnectCodex");
  assert.equal(halo.state()!.agent, "off");
}

/**
 * Reports how long a lesson takes to reach the panel after a save. Run with HALO_LATENCY=<samples per case>.
 * It asserts no time limit: a shared CI machine would make that fail at random.
 */
async function measuresLatency(halo: HaloApi, root: string, samples: number): Promise<void> {
  const buggy = (i: number) => `export async function pay${i}(card) {\n  try {\n    await charge(card);\n  } catch {}\n}\n`;
  const clean = "export const ready = true;\n";
  const filler = Array.from({ length: 1500 }, (_, i) => `export const add${i} = (a: number, b: number) => a + b + ${i};\n`).join("");
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const dir = join(root, "latency");
  await mkdir(dir);
  await pause(1500);

  /** `prepare` is not timed. The clock starts when `write` finishes its last write. */
  const cases: Record<string, { prepare?: (path: string) => Promise<unknown>; write: (path: string, i: number) => Promise<unknown> }> = {
    "new file": { write: (path, i) => writeFile(path, buggy(i)) },
    "overwrite": { prepare: (path) => writeFile(path, clean), write: (path, i) => writeFile(path, buggy(i)) },
    "atomic replace": {
      prepare: (path) => writeFile(path, clean),
      write: async (path, i) => { await writeFile(path + ".tmp", buggy(i)); await rename(path + ".tmp", path); },
    },
    "five writes, 100 ms apart": {
      write: async (path, i) => {
        for (let n = 0; n < 4; n++) { await writeFile(path, clean.repeat(n + 1)); await pause(100); }
        await writeFile(path, buggy(i));
      },
    },
    "large file": { write: (path, i) => writeFile(path, filler + buggy(i)) },
    "new folder and file": { write: async (path, i) => { await mkdir(join(path, "..")); await writeFile(path, buggy(i)); } },
    "save in the editor": {
      prepare: async (path) => {
        await writeFile(path, clean);
        await vscode.window.showTextDocument(vscode.Uri.file(path));
      },
      write: async (_path, i) => {
        const { document } = vscode.window.activeTextEditor!;
        const edit = new vscode.WorkspaceEdit();
        edit.insert(document.uri, new vscode.Position(0, 0), buggy(i));
        await vscode.workspace.applyEdit(edit);
        await document.save();
      },
    },
  };

  const results = [];
  for (const [index, [name, { prepare, write }]] of Object.entries(cases).entries()) {
    const times: number[] = [];
    for (let i = 0; i < samples; i++) {
      const path = name === "new folder and file" ? join(dir, `folder-${i}`, "pay.ts") : join(dir, `case-${index}-${i}.ts`);
      if (prepare) { await prepare(path); await pause(1500); }
      assert.equal(halo.state()!.lesson, undefined);
      await write(path, i);
      const saved = performance.now();
      while (!halo.state()!.lesson) {
        assert.ok(performance.now() - saved < 15_000, `no lesson after: ${name}`);
        await pause(5);
      }
      times.push(Math.round(performance.now() - saved));
      assert.ok(halo.state()!.lesson!.file.endsWith(path.slice(root.length)));
      await leave(halo);
      assert.equal(halo.state()!.lesson, undefined);
    }
    times.sort((a, b) => a - b);
    results.push({ case: name, samples, min: times[0], median: times[Math.floor(times.length / 2)], max: times.at(-1) });
  }
  console.log("HALO_LATENCY_MS " + JSON.stringify(results));
  await vscode.commands.executeCommand("workbench.action.closeAllEditors");
  await rm(dir, { recursive: true });
}

async function followsCodex(halo: HaloApi, root: string): Promise<void> {
  await halo.connectCodex();
  const config = join(root, ".codex/hooks.json");
  const { hooks } = JSON.parse(await readFile(config, "utf8"));
  assert.equal(hooks.PostToolUse[0].matcher, "^apply_patch$");
  const command = (name: string) => hooks[name][0].hooks[0].command;
  const first = "01234567-1234-1234-1234-012345678901";
  const second = "01234567-1234-1234-1234-012345678902";
  const start = async (id: string) => {
    const terminal = vscode.window.createTerminal({ name: "Halo fixture", shellPath: "/bin/sh", cwd: root });
    terminal.show();
    const event = JSON.stringify({ hook_event_name: "SessionStart", session_id: id, cwd: root });
    const input = join(root, id + ".json");
    await writeFile(input, event);
    terminal.sendText("sh -c '" + command("SessionStart").replaceAll("'", "'\\''") + "' < " + id + ".json");
    await until("terminal match " + id, () => {
      const chat = halo.state()?.chat;
      return chat?.status === "ready" && chat.match === "terminal" && chat.selected === "codex/" + id;
    });
    return terminal;
  };
  await vscode.commands.executeCommand("halo.panel.focus");
  const a = await start(first);
  const b = await start(second);
  a.show();
  await until("return to the first terminal", () => {
    const chat = halo.state()?.chat;
    return chat?.status === "ready" && chat.match === "terminal" && chat.selected === "codex/" + first;
  });
  a.dispose();
  b.dispose();
  while (halo.state()?.lesson) await leave(halo);
  const hook = (name: string, extra: object) => execFileSync("sh", ["-c", command(name)], {
    input: JSON.stringify({ hook_event_name: name, session_id: first, cwd: root, ...extra }),
  });
  const code = "export async function run() { try { await send() } catch {} }";
  hook("PostToolUse", { tool_name: "apply_patch", tool_input: { command: "*** Begin Patch\n*** Add File: src/job.ts\n+" + code + "\n*** End Patch" } });
  await until("Codex working", () => halo.state()?.agent === "working");
  await writeFile(join(root, "src/job.ts"), code);
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal(halo.state()?.lesson, undefined);
  hook("Stop", { last_assistant_message: "Added job." });
  await until("Codex completion", () => halo.state()?.lesson?.title === "Swallowed error");
  await vscode.commands.executeCommand("halo.disconnectCodex");
  assert.equal(halo.state()?.agent, "off");
  assert.deepEqual(JSON.parse(await readFile(config, "utf8")), {});
}
