import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Mentor } from "../src/app/mentor";
import { Session, type Host, type Store } from "../src/app/session";
import type { Finding, Lesson } from "../src/core/concept";
import type { Progress } from "../src/core/progress";
import { detect } from "../src/core/registry";
import { SarvamClient } from "../src/sarvam/client";
import type { ViewState } from "../src/shared/view";
import { fakeSarvam } from "./fake-sarvam";

const read = (name: string) => readFileSync(new URL(`../examples/chai-store/src/services/${name}`, import.meta.url), "utf8");
const orders = read("orders.ts");

let server: Awaited<ReturnType<typeof fakeSarvam>>;
beforeEach(async () => void (server = await fakeSarvam()));
afterEach(() => server.close());

function setup({ key = true, speak = true } = {}) {
  let state!: ViewState;
  let progress: Progress = {};
  let finished: string[] = [];
  const log = { played: [] as string[], silenced: 0, notes: [] as Lesson["notes"], sandboxes: [] as Finding[] };
  const host: Host = {
    render: (s) => void (state = structuredClone(s)),
    level: () => {},
    play: (audio) => void log.played.push(audio),
    silence: () => void log.silenced++,
    highlight: (_, notes) => void (log.notes = notes),
    openSandbox: async (f) => void log.sandboxes.push(f),
    record: async () => ({ stop: async () => ({ wav: new Uint8Array([1, 2, 3]), seconds: 6 }) }),
  };
  const store: Store = {
    progress: () => progress,
    saveProgress: (p) => void (progress = p),
    finished: () => finished,
    saveFinished: (ids) => void (finished = ids),
  };
  const client = new SarvamClient({ apiKey: "test-key", baseUrl: server.url, retryDelayMs: 1 });
  const mentor = new Mentor(() => (key ? client : undefined));
  const session = new Session(host, mentor, store, { language: "hinglish", speakReplies: speak, hasKey: key });
  const change = (file: string, source: string) => session.fileChanged(file, source, detect(source, file)!);
  return { session, host, mentor, log, change, get state() { return state; }, get progress() { return progress; } };
}

const bodyOf = (path: string) => JSON.parse(server.calls.find((c) => c.path === path)!.body);

describe("without a key", () => {
  it("teaches the whole loop offline", async () => {
    const t = setup({ key: false });
    t.change("orders.ts", orders);
    expect(t.state.lesson!.question).toContain("100 orders");
    expect(t.state.lesson!.picture).toBeUndefined();
    expect(t.log.notes).toEqual([]);

    await t.session.submit("101");
    expect(t.state.lesson!.turns[1]!.text).toMatch(/^Bilkul sahi\. Loop mein findUnique/);
    expect(t.state.lesson!.picture).toBeDefined();
    expect(t.state.lesson!.picture).not.toHaveProperty("before");
    expect(t.state.lesson!.status).toBe("understood");
    expect(t.log.notes.map((n) => n.text)).toEqual(["runs once", "runs for every order"]);
    expect(t.progress["n-plus-one"]!.status).toBe("understood");

    await t.session.openSandbox();
    expect(t.state.lesson!.challenge!.status).toBe("open");
    const id = t.state.lesson!.id;
    t.session.sandboxSaved(id, orders);
    expect(t.state.lesson!.challenge!.status).toBe("still-there");
    t.session.sandboxSaved(id, orders.replace(/ {2}for \([\s\S]*? {2}}\n/, "  await db.customer.findMany({ where: {} });\n"));
    expect(t.state.lesson!.challenge!.status).toBe("fixed");
    expect(t.state.lesson!.picture).toMatchObject({
      rows: [
        { line: 6, label: "order", repeats: false },
        { line: 13, label: "customer", repeats: false },
      ],
      before: [{ repeats: false }, { repeats: true }],
    });
    expect(t.state.lesson!.status).toBe("practised");
    expect(t.progress["n-plus-one"]!.status).toBe("practised");
    expect(server.calls).toEqual([]);
  });

  it("does not pretend to grade a free-form answer", async () => {
    const t = setup({ key: false });
    t.change("payments.ts", read("payments.ts"));
    await t.session.submit("log mein dikhega");
    expect(t.state.lesson!.turns[1]!.text).toMatch(/^Apne jawab ko isse milao/);
    expect(t.progress["swallowed-error"]!.status).toBe("met");
  });

  it("explains why follow-ups and voice are unavailable", async () => {
    const t = setup({ key: false });
    t.change("orders.ts", orders);
    await t.session.toggleMic();
    expect(t.state.notice).toMatch(/key/);
    await t.session.reveal();
    await t.session.submit("aur batao");
    expect(t.state.notice).toMatch(/key/);
  });
});

describe("with Sarvam", () => {
  it("runs a spoken answer through every product", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    await t.session.toggleMic();
    expect(t.state.activity).toBe("listening");
    await t.session.toggleMic();

    expect(t.state.lesson!.turns).toEqual([
      { who: "you", text: "पहले एक, फिर हर order के लिए एक और। तो 101?", seconds: 6 },
      { who: "halo", text: expect.stringMatching(/^Bilkul sahi/) },
    ]);
    expect(t.log.played).toEqual(["UklGRg=="]);
    // 101 is settled in code, so Prism is not needed.
    expect(server.calls.map((c) => c.path)).toEqual(["/speech-to-text", "/v2/chat/completions", "/transliterate", "/text-to-speech"]);
    expect(server.calls.every((c) => c.key === "test-key")).toBe(true);

    const speech = server.calls[0]!;
    expect(speech.contentType).toMatch(/^multipart\/form-data/);
    expect(speech.body).toMatch(/name="model"\r\n\r\nsaaras:v4/);
    expect(speech.body).toMatch(/name="mode"\r\n\r\ncodemix/);
    expect(speech.body).toMatch(/name="keyterms"\r\n\r\n\["getRecentOrders","findUnique"/);
    expect(bodyOf("/v2/chat/completions").model).toBe("sarvam-105b-conversations");
    expect(bodyOf("/v2/chat/completions").messages[0].content).toContain("1 + 1 x 100 = 101 queries");
    // Hindi is spoken from Devanagari, with markdown removed.
    expect(bodyOf("/text-to-speech")).toMatchObject({ model: "bulbul:v4-flash", language_code: "hi-IN", text: expect.stringMatching(/^बिल्कुल सही। Loop में findUnique/) });
  });

  it("asks Prism when the answer is not a number", async () => {
    const t = setup({ speak: false });
    server.replies["/v2/chat/completions"] = { choices: [{ message: { content: "सही पकड़ा।" } }] };
    t.change("payments.ts", read("payments.ts"));
    await t.session.submit("pata nahi chalega kyunki catch khaali hai");
    expect(bodyOf("/v2/systemone").questions.answer).toMatchObject({ type: "choice" });
    expect(Object.keys(bodyOf("/v2/systemone").questions.answer.criteria)).toEqual(["correct", "partial", "incorrect", "unsure"]);
    expect(t.progress["swallowed-error"]!.status).toBe("understood");
    expect(t.log.played).toEqual([]);
  });

  it("replaces a reply that invents a number", async () => {
    const t = setup();
    server.replies["/v2/chat/completions"] = { choices: [{ message: { content: "असल में 250 queries चलती हैं।" } }] };
    t.change("orders.ts", orders);
    await t.session.submit("101");
    expect(t.state.lesson!.turns[1]!.text).toContain("total 101 queries");
  });

  it("retries once when busy, then falls back and says so", async () => {
    const t = setup();
    server.fail("/v2/chat/completions", 503, 1);
    t.change("orders.ts", orders);
    await t.session.submit("101");
    expect(t.state.notice).toBeUndefined();

    server.fail("/v2/chat/completions", 402);
    t.session.next();
    t.change("payments.ts", read("payments.ts"));
    await t.session.submit("kuch nahi hoga");
    expect(t.state.notice).toMatch(/credits/);
    expect(t.state.lesson!.turns[1]!.text).toContain("Khaali catch");
  });

  it("shows Devanagari when transliteration fails", async () => {
    const t = setup();
    server.fail("/transliterate", 400);
    t.change("orders.ts", orders);
    await t.session.submit("101");
    expect(t.state.lesson!.turns[1]!.text).toMatch(/^बिल्कुल/);
  });

  it("drops a reply that arrives after moving on", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    t.change("payments.ts", read("payments.ts"));
    const pending = t.session.submit("101");
    t.session.next();
    await pending;
    expect(t.state.lesson!.title).toBe("Swallowed error");
    expect(t.state.lesson!.turns).toEqual([]);
    expect(t.log.played).toEqual([]);
  });

  it("never sends secrets from the learner's code", async () => {
    const t = setup();
    t.change("pay.ts", `export async function pay() { const apiKey = "super-secret-value"; try { await charge(apiKey) } catch {} }`);
    await t.session.submit("kuch nahi");
    expect(server.calls.length).toBeGreaterThan(0);
    expect(server.calls.map((c) => c.body).join()).not.toContain("super-secret-value");
  });
});

it("says why the microphone failed and lets the learner carry on", async () => {
  const t = setup();
  t.host.record = async () => ({ stop: async () => { throw new Error("device busy"); } });
  t.change("orders.ts", orders);
  await t.session.toggleMic();
  await t.session.toggleMic();
  expect(t.state).toMatchObject({ activity: "idle", notice: expect.stringContaining("device busy") });
});

it("cancels when the mic is stopped before it has opened", async () => {
  const t = setup();
  let stopped = 0;
  let open!: () => void;
  t.host.record = () => new Promise((resolve) => (open = () => resolve({ stop: async () => (stopped++, { wav: new Uint8Array(), seconds: 0 }) })));
  t.change("orders.ts", orders);
  const opening = t.session.toggleMic();
  await t.session.toggleMic();
  expect(t.state.activity).toBe("idle");
  open();
  await opening;
  expect(stopped).toBe(1);
  expect(t.state).toMatchObject({ activity: "idle", lesson: { turns: [] } });
});

describe("turning sound off while a clip is being fetched", () => {
  async function played(ask: (t: ReturnType<typeof setup>) => Promise<void>) {
    const t = setup({ key: false });
    let deliver!: (audio: string) => void;
    t.mentor.speak = () => new Promise((resolve) => (deliver = resolve));
    t.change("orders.ts", orders);
    const asked = ask(t);
    await vi.waitUntil(() => deliver);
    t.session.configure({ speakReplies: false });
    deliver("clip");
    await asked;
    return t.log.played;
  }

  it("keeps a reply quiet", async () => expect(await played((t) => t.session.submit("101"))).toEqual([]));
  it("still plays a question the learner asked to hear", async () => expect(await played((t) => t.session.hear())).toEqual(["clip"]));
});

it("says so when the sandbox cannot open, and lets the learner try again", async () => {
  const t = setup({ key: false });
  const { openSandbox } = t.host;
  t.change("orders.ts", orders);
  await t.session.submit("101");
  t.host.openSandbox = async () => { throw new Error("gone"); };
  await t.session.openSandbox();
  expect(t.state).toMatchObject({ notice: expect.stringContaining("Sandbox"), lesson: { challenge: { status: "ready" } } });
  t.host.openSandbox = openSandbox;
  await t.session.openSandbox();
  expect(t.state.notice).toBeUndefined();
  expect(t.state.lesson!.challenge!.status).toBe("open");
});

describe("the queue", () => {
  it("counts fixing the real file", () => {
    const t = setup({ key: false });
    t.change("payments.ts", read("payments.ts"));
    t.change("payments.ts", read("payments.ts").replace("catch (error) {}", "catch (error) { throw error }"));
    expect(t.progress["swallowed-error"]!.status).toBe("practised");
  });

  it("does not bring back a finished lesson", () => {
    const t = setup({ key: false });
    t.change("orders.ts", orders);
    t.session.next();
    t.change("orders.ts", orders + "\n// touched");
    expect(t.state.lesson).toBeUndefined();
  });

  it("prefers a concept the learner has not met", async () => {
    const t = setup({ key: false });
    t.change("orders.ts", orders);
    await t.session.submit("101");
    t.change("again.ts", orders);
    t.change("payments.ts", read("payments.ts"));
    t.session.next();
    expect(t.state.lesson!.title).toBe("Swallowed error");
  });
});
