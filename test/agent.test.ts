import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Companion } from "../src/app/companion";
import { LessonWriter, parseDraft } from "../src/app/lesson-writer";
import { Mentor } from "../src/app/mentor";
import { Session, type Host, type Store } from "../src/app/session";
import { regionsOf, textOf, type AgentTurn } from "../src/core/agent-turn";
import type { Progress } from "../src/core/progress";
import { detect } from "../src/core/registry";
import { addHooks, hasHooks, hookCommand, parseEvent, removeHooks } from "../src/extension/claude-hooks";
import { SarvamClient } from "../src/sarvam/client";
import type { SavedLesson } from "../src/core/saved-lesson";
import type { ViewState } from "../src/shared/view";
import { fakeSarvam } from "./fake-sarvam";
import { savedLessons } from "./saved-lessons";

const source = `import { redis } from "./redis";

export async function getPrice(id) {
  const cached = await redis.get(id);
  if (cached) return cached;
  const price = await load(id);
  await redis.set(id, price, "EX", 300);
  return price;
}
`;
const file = "file:///p/src/price.ts";
const turnFor = (text = source): AgentTurn => ({ message: "Added a cache.", changes: [{ file, source: text, regions: regionsOf(text, [text]) }] });
const draft = {
  title: "Stale cache",
  file: 1,
  line: 'await redis.set(id, price, "EX", 300);',
  question: "The price changes to 500. What does the user see?",
  facts: ["The cache is kept for 300 seconds."],
  explanation: "The old price, for up to 300 seconds.",
  note: "old price stays here",
};

let server: Awaited<ReturnType<typeof fakeSarvam>>;
beforeEach(async () => {
  server = await fakeSarvam();
  judges("right", 0.9);
});
afterEach(() => server.close());
const says = (value: unknown, prefix = "") =>
  void (server.replies["/v2/chat/completions"] = { choices: [{ message: { content: prefix + JSON.stringify(value) } }] });
const judges = (choice: string, confidence: number) =>
  void (server.replies["/v2/systemone"] = { answers: { answer: { choice, confidence } } });

function setup({ key = true } = {}) {
  let state!: ViewState;
  let progress: Progress = {};
  let finished: string[] = [];
  let written: SavedLesson[] = [];
  const host: Host = {
    render: (s) => void (state = structuredClone(s)),
    level: () => {}, play: () => {}, silence: () => {}, highlight: () => {},
    openSandbox: async () => { throw new Error("there is no sandbox for these"); },
    record: async () => { throw new Error("not used"); },
  };
  const store: Store = {
    topics: () => [], saveTopics: async () => {},
    progress: () => progress, saveProgress: (p) => void (progress = p), finished: () => finished, saveFinished: (f) => void (finished = f), written: () => written, saveWritten: (f) => void (written = f) };
  const client = new SarvamClient({ apiKey: "k", baseUrl: server.url, retryDelayMs: 1 });
  const sarvam = () => (key ? client : undefined);
  const session = new Session(host, new Mentor(sarvam), store, { language: "english", speakReplies: false, hasKey: key, visible: true, trusted: true }, savedLessons);
  return { session, companion: new Companion(session, new LessonWriter(sarvam)), get state() { return state; }, get progress() { return progress; } };
}

describe("finding what the agent wrote", () => {
  it("survives reformatting and edits elsewhere", () => {
    const now = "// new header\n\n" + source.replace("  await redis.set", "      await redis.set");
    const regions = regionsOf(now, ['  await redis.set(id, price, "EX", 300);']);
    expect(regions).toEqual([{ from: 6, to: 12 }]);
    expect(textOf({ file, source: now, regions })).toContain("redis.set");
  });
  it("ignores code that is no longer there, and lines that are everywhere", () => expect(regionsOf(source, ["gone();", "}", "});"])).toEqual([]));
});

describe("writing a lesson", () => {
  const write = (turn = turnFor()) => new LessonWriter(() => new SarvamClient({ apiKey: "k", baseUrl: server.url })).write(turn, "english", ["N+1 query"]);

  it("points at the real line", async () => {
    says(draft, "Here you go:\n```json\n");
    const finding = (await write())!;
    expect(finding.focus).toEqual({ line: 7, column: 2, endLine: 7, endColumn: 40 });
    expect(finding.written!.title).toBe("Stale cache");
  });
  it("accepts the file number as text, which Sarvam 105B sometimes sends", async () => {
    says({ ...draft, file: "1" });
    expect(await write()).toBeDefined();
  });
  it("tells the model what the learner already knows, and hides secrets", async () => {
    says(draft);
    await write(turnFor(source + '\nconst apiKey = "abcdef123456";\n'));
    const { body } = server.calls.find((c) => c.path === "/v2/chat/completions")!;
    expect(JSON.parse(body).model).toBe("glm5.3");
    expect(body).toContain("N+1 query");
    expect(body).not.toContain("abcdef123456");
  });
  it.each([
    ["a line that is not in the code", { ...draft, line: "await cache.flushEverything();" }],
    ["a file that does not exist", { ...draft, file: 4 }],
    ["a number from nowhere in the answer", { ...draft, explanation: "It lasts 900 seconds." }],
    ["a missing question", { ...draft, question: "" }],
    ["nothing worth teaching", {}],
  ])("drops %s", async (_, reply) => {
    says(reply);
    expect(await write()).toBeUndefined();
  });
  it.each([["wrong", 0.95], ["right", 0.6]])("drops a lesson the check calls %s at %d", async (choice, confidence) => {
    says(draft);
    judges(choice, confidence);
    expect(await write()).toBeUndefined();
  });
  it("does not throw on text that is not JSON", () => expect(parseDraft("Sorry, I cannot do that.")).toBeUndefined());
});

describe("following an agent", () => {
  const loop = "async function f(ids) {\n  for (const id of ids) {\n    await db.user.findUnique({ where: { id } });\n  }\n}\n";

  it("waits for the agent to finish, then teaches from its work", async () => {
    const t = setup();
    says(draft);
    judges("right", 0.9);
    t.companion.working();
    t.session.fileChanged(file, source, detect(source, file)!);
    expect(t.state.agent).toBe("working");
    expect(t.state.lesson).toBeUndefined();
    await t.companion.finished(turnFor());
    expect(t.state).toMatchObject({ agent: "ready", lesson: { title: "Stale cache", written: true, line: 7 } });

    judges("correct", 0.9);
    says("Right.");
    await t.session.submit("the old one");
    expect(t.state.lesson!.answered).toBe(true);
    expect(t.state.lesson!.challenge).toBeUndefined();
    expect(Object.values(t.progress)).toMatchObject([{ title: "Stale cache", status: "understood" }]);
    await t.session.openSandbox();
    t.session.next();
    expect(t.state.lesson).toBeUndefined();
  });
  it("holds back our own findings too", () => {
    const t = setup({ key: false });
    t.companion.working();
    t.session.fileChanged(file, loop, detect(loop, file)!);
    expect(t.state.lesson).toBeUndefined();
    t.companion.idle();
    expect(t.state.lesson!.title).toBe("N+1 query");
  });
  it("still works without a key, from our own checks alone", async () => {
    const t = setup({ key: false });
    await t.companion.finished(turnFor());
    expect(t.state.agent).toBe("ready");
    expect(server.calls).toEqual([]);
  });
  it("keeps the lesson when the line moves, and drops a waiting one when the line goes", async () => {
    const t = setup();
    says(draft);
    judges("right", 0.9);
    t.session.fileChanged("other.ts", loop, detect(loop, "other.ts")!);
    await t.companion.finished(turnFor());
    expect(t.state.waiting).toBe(1);
    t.session.fileChanged(file, "\n\n" + source, []);
    expect(t.state.waiting).toBe(1);
    t.session.fileChanged(file, "export {};\n", []);
    expect(t.state.waiting).toBe(0);
  });
  it("says so when Sarvam cannot be used", async () => {
    const t = setup();
    server.fail("/v2/chat/completions", 402);
    await t.companion.finished(turnFor());
    expect(t.state.notice).toMatch(/credits/);
    expect(t.state.agent).toBe("ready");
  });
  it("stays quiet if the agent starts again while Halo is reading", async () => {
    const t = setup();
    says(draft);
    judges("right", 0.9);
    const reading = t.companion.finished(turnFor());
    t.companion.working();
    await reading;
    expect(t.state).toMatchObject({ agent: "working", waiting: 1 });
    expect(t.state.lesson).toBeUndefined();
  });
});

describe("Claude Code hooks", () => {
  const command = hookCommand("/tmp/it's here/inbox");
  const theirs = { permissions: { allow: ["Bash(ls)"] }, hooks: { Stop: [{ hooks: [{ type: "command", command: "say done" }] }] } };

  it("adds ours once, keeps theirs, and leaves no trace when removed", () => {
    const before = JSON.stringify(theirs, null, 2) + "\n";
    const once = addHooks(before, command);
    expect(hasHooks(once, command)).toBe(true);
    expect(addHooks(once, command)).toBe(once);
    expect(JSON.parse(once).hooks.Stop).toHaveLength(2);
    expect(removeHooks(once, command)).toBe(before);
    expect(removeHooks(addHooks("", command), command)).toBe("{}\n");
  });
  it("refuses to touch settings it cannot read", () => expect(() => addHooks("{ // comment", command)).toThrow());

  it.skipIf(process.platform === "win32")("saves an event privately, prints nothing, and never fails", () => {
    const inbox = mkdtempSync(join(tmpdir(), "halo's "));
    const input = JSON.stringify({ hook_event_name: "Stop", session_id: "s", cwd: "/p", last_assistant_message: "Done." });
    expect(execFileSync("sh", ["-c", hookCommand(inbox)], { input }).toString()).toBe("");
    const [name] = readdirSync(inbox);
    expect(statSync(join(inbox, name!)).mode & 0o077).toBe(0);
    expect(parseEvent(readFileSync(join(inbox, name!), "utf8"))).toEqual({ kind: "stop", session: "s", cwd: "/p", message: "Done." });
    // No input here: the command exits without reading it, and writing to a closed pipe fails with EPIPE.
    expect(execFileSync("sh", ["-c", hookCommand("/nowhere/at/all")]).toString()).toBe("");
  });
  it("reads writes and edits, and ignores everything else", () => {
    const event = (tool_input: object) => parseEvent(JSON.stringify({ hook_event_name: "PostToolUse", session_id: "s", cwd: "/p", tool_input }));
    expect(event({ file_path: "/p/a.ts", content: "x" })).toMatchObject({ kind: "edit", file: "/p/a.ts", written: "x" });
    expect(event({ file_path: "/p/a.ts", old_string: "x", new_string: "y" })).toMatchObject({ written: "y" });
    expect(event({ command: "ls" })).toBeUndefined();
    expect(parseEvent("not json")).toBeUndefined();
  });
});
