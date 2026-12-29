import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Mentor } from "../src/app/mentor";
import { Session, type Host, type Store } from "../src/app/session";
import type { Finding, Lesson } from "../src/core/concept";
import type { Progress } from "../src/core/progress";
import { exerciseFor, type Simulation } from "../src/core/exercises";
import { detect } from "../src/core/registry";
import { startRecording } from "../src/extension/recorder";
import { SarvamClient } from "../src/sarvam/client";
import type { SavedLesson } from "../src/core/saved-lesson";
import type { ViewState } from "../src/shared/view";
import { fakeSarvam } from "./fake-sarvam";
import { savedLessons } from "./saved-lessons";

const read = (name: string) => readFileSync(new URL(`../examples/chai-store/src/services/${name}`, import.meta.url), "utf8");
const orders = read("orders.ts");

let server: Awaited<ReturnType<typeof fakeSarvam>>;
beforeEach(async () => void (server = await fakeSarvam()));
afterEach(() => {
  vi.unstubAllEnvs();
  return server.close();
});

function setup({ key = true, speak = true, saved = {} as Progress, topics = [] as unknown, now = () => new Date() } = {}) {
  let state!: ViewState;
  let progress = saved;
  let finished: string[] = [];
  const log = { played: [] as string[], silenced: 0, notes: [] as Lesson["notes"], sandboxes: [] as Finding[] };
  const host: Host = {
    render: (s) => void (state = structuredClone(s)),
    level: () => {},
    play: (audio) => void log.played.push(audio),
    silence: () => void log.silenced++,
    highlight: (_, notes) => void (log.notes = notes),
    openSandbox: async (f) => void log.sandboxes.push(f),
    record: async (onLevel) => (onLevel(0.5), { stop: async () => ({ wav: new Uint8Array([1, 2, 3]), seconds: 6 }) }),
  };
  let written: SavedLesson[] = [];
  const store: Store = {
    topics: () => topics, saveTopics: async (value) => void (topics = structuredClone(value)),
    progress: () => progress,
    saveProgress: (p) => void (progress = p),
    finished: () => finished,
    saveFinished: (ids) => void (finished = ids),
    written: () => written,
    saveWritten: (findings) => void (written = findings),
  };
  const client = new SarvamClient({ apiKey: "test-key", baseUrl: server.url, retryDelayMs: 1 });
  const mentor = new Mentor(() => (key ? client : undefined));
  const session = new Session(host, mentor, store, { language: "hinglish", speakReplies: speak, hasKey: key, visible: true, trusted: true }, savedLessons, now);
  const change = (file: string, source: string) => session.fileChanged(file, source, detect(source, file)!);
  return { session, host, store, mentor, log, change, get state() { return state; }, get progress() { return progress; } };
}

const bodyOf = (path: string) => JSON.parse(server.calls.find((c) => c.path === path)!.body);

describe("asking for a lesson", () => {
  it("tells the panel which lessons the learner asked for", () => {
    const t = setup();
    t.change("orders.ts", orders);
    expect(t.state.lesson!.asked).toBe(false);
    t.session.focusFile("orders.ts");
    expect(t.state.lesson!.asked).toBe(true);
    t.change("payments.ts", read("payments.ts"));
    t.session.next();
    expect(t.state.lesson!.file).toBe("payments.ts");
    expect(t.state.lesson!.asked).toBe(false);
  });
});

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
    expect(t.state.lesson!.picture).not.toHaveProperty("originalRows");
    expect(t.state.lesson!.status).toBe("understood");
    expect(t.log.notes.map((n) => n.text)).toEqual(["ek baar chalta hai", "har order ke liye chalta hai"]);
    expect(t.progress["n-plus-one"]!.status).toBe("understood");

    await t.session.openSandbox();
    expect(t.state.lesson!.challenge!.status).toBe("open");
    const id = t.state.lesson!.id;
    t.session.sandboxSaved(id, orders);
    expect(t.state.lesson!.challenge!.status).toBe("still-there");
    const { checks, ...result } = t.state.lesson!.challenge!;
    t.session.sandboxSaved(id, orders);
    // The same result again, but a new check, so the panel can announce it again.
    expect(t.state.lesson!.challenge).toEqual({ ...result, checks: checks + 1 });
    t.session.sandboxSaved(id, orders.replace(/ {2}for \([\s\S]*? {2}}\n/, "  await db.customer.findMany({ where: {} });\n"));
    expect(t.state.lesson!.challenge!.status).toBe("fixed");
    expect(t.state.lesson!.picture).toMatchObject({
      rows: [
        { line: 6, label: "order", repeats: false },
        { line: 13, label: "customer", repeats: false },
      ],
      originalRows: [{ repeats: false }, { repeats: true }],
    });
    expect(t.state.lesson!.status).toBe("practised");
    expect(t.progress["n-plus-one"]!.status).toBe("practised");
    expect(server.calls).toEqual([]);
  });

  it.each([
    ["१०१", "बिल्कुल सही।"],
    ["तो १००", "आधा सही है।"],
    ["शायद 2", "अच्छा guess, पर देखो।"],
    ["पता नहीं", "कोई बात नहीं, साथ में देखते हैं।"],
  ])("grades %s in Hindi", async (answer, opener) => {
    const t = setup({ key: false });
    t.session.configure({ language: "hindi" });
    t.change("orders.ts", orders);
    await t.session.submit(answer);
    expect(t.state.lesson!.turns[1]!.text).toBe(`${opener} Loop में findUnique हर order के लिए एक अलग query चलाता है। 100 orders मतलब total 101 queries। इसे N+1 problem कहते हैं।`);
  });

  it.each([["hinglish", "Pata nahi"], ["hindi", "पता नहीं"], ["english", "I don't know"]] as const)("says it does not know in %s", async (language, words) => {
    const t = setup({ key: false });
    t.session.configure({ language });
    t.change("orders.ts", orders);
    await t.session.reveal();
    expect(t.state.lesson!.turns[0]!.text).toBe(words);
    expect(t.state.lesson!.status).toBe("met");
  });

  it("uses the current language when a built-in reply arrives after switching", async () => {
    const t = setup({ key: false });
    t.change("orders.ts", orders);
    const pending = t.session.submit("1");
    t.session.configure({ language: "english" });
    await pending;
    expect(t.state.lesson!.turns[1]!.text).toMatch(/^Good guess, but look closer/);
    t.session.configure({ language: "hinglish" });
    expect(t.state.lesson!.turns[1]!.text).toMatch(/^Achha guess/);
  });

  it("says the explanation again when the language changes", async () => {
    const t = setup({ key: false });
    t.change("orders.ts", orders);
    await t.session.submit("1");
    await t.session.submit("why?");
    t.session.configure({ language: "english" });
    expect(t.state.lesson!.turns.map((turn) => turn.text)).toEqual(["1", expect.stringMatching(/^Good guess, but look closer\. Inside the loop/), "why?"]);
    expect(t.state.notice).toBeUndefined();
    t.session.configure({ language: "hinglish" });
    expect(t.state.lesson!.turns[1]!.text).toMatch(/^Achha guess, par dekho\. Loop mein/);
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
    // 101 is settled in code, so Prism only checks the reply.
    const paths = server.calls.map((c) => c.path);
    expect(paths.slice(0, 3)).toEqual(["/speech-to-text", "/v2/chat/completions", "/v2/systemone"]);
    // The voice does not wait for the Roman text. This model answers with other words, so Transliterate steps in.
    expect(paths.slice(3).sort()).toEqual(["/text-to-speech", "/transliterate", "/v2/chat/completions"]);
    expect(server.calls.every((c) => c.key === "test-key")).toBe(true);

    const speech = server.calls[0]!;
    expect(speech.contentType).toMatch(/^multipart\/form-data/);
    expect(speech.body).toMatch(/name="model"\r\n\r\nsaaras:v4/);
    expect(speech.body).toMatch(/name="mode"\r\n\r\ncodemix/);
    expect(speech.body).toMatch(/name="keyterms"\r\n\r\n\["getRecentOrders","findUnique"/);
    expect(bodyOf("/v2/chat/completions").model).toBe("sarvam-105b-conversations");
    expect(bodyOf("/v2/chat/completions").messages[0].content).toContain("1 + 1 x 100 = 101 queries");
    // A recall uses Halo's own sample, so the prompt must not say whose code it is.
    expect(bodyOf("/v2/chat/completions").messages[0].content).not.toMatch(/agent|learner's code/);
    // Hindi is spoken from Devanagari, with markdown removed.
    expect(bodyOf("/text-to-speech")).toMatchObject({ model: "bulbul:v4-flash", language_code: "hi-IN", text: expect.stringMatching(/^बिल्कुल सही। Loop में findUnique/) });
  });

  it("fetches the voice without waiting for the Roman text", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    let deliver!: (roman: string) => void;
    vi.spyOn(SarvamClient.prototype, "toRoman").mockReturnValueOnce(new Promise((resolve) => (deliver = resolve)));
    const speak = vi.spyOn(t.mentor, "speak");
    const said = t.session.submit("101");
    await vi.waitFor(() => expect(speak).toHaveBeenCalledOnce());
    expect(t.state.lesson!.turns).toHaveLength(1);
    expect(t.log.played).toEqual([]);

    deliver("Bilkul sahi.");
    await said;
    expect(t.state.lesson!.turns[1]!.text).toBe("Bilkul sahi.");
    expect(t.log.played).toHaveLength(1);
    expect(speak).toHaveBeenCalledOnce();
  });

  it("teaches in Hindi without the Roman script step", async () => {
    const t = setup();
    t.session.configure({ language: "hindi" });
    t.change("orders.ts", orders);
    expect(t.state.lesson!.question).toBe("100 orders load करने पर कितनी queries चलेंगी?");
    await t.session.toggleMic();
    await t.session.toggleMic();

    expect(server.calls.map((c) => c.path)).toEqual(["/speech-to-text", "/v2/chat/completions", "/v2/systemone", "/text-to-speech"]);
    expect(server.calls[0]!.body).toMatch(/name="mode"\r\n\r\ncodemix/);
    expect(server.calls[0]!.body).toMatch(/name="language_code"\r\n\r\nhi-IN/);
    expect(bodyOf("/v2/chat/completions").messages[0].content).toContain("Write it in Devanagari");
    const said = "बिल्कुल सही। Loop में findUnique हर order के लिए चलता है, इसलिए 101 queries।";
    expect(t.state.lesson!.turns[1]!.text).toBe(said);
    expect(bodyOf("/text-to-speech")).toMatchObject({ language_code: "hi-IN", text: said });
    expect(t.state.lesson!.status).toBe("understood");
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

  it.each([
    ["no idea", "Koi baat nahi"],
    ["100", "Aadha sahi hai"],
    ["2", "Achha guess"],
  ])("falls back to the built-in reply for %s when the check refuses the written one", async (answer, opener) => {
    const t = setup({ speak: false });
    server.replies["/v2/systemone"] = { answers: { answer: { choice: "endorses", confidence: 0.9 } } };
    t.change("orders.ts", orders);
    await t.session.submit(answer);
    expect(t.state.lesson!.turns[1]!.text.startsWith(opener)).toBe(true);
    expect(t.state.notice).toBeUndefined();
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
  t.host.record = async (onLevel) => (onLevel(0.5), { stop: async () => { throw new Error("device busy"); } });
  t.change("orders.ts", orders);
  await t.session.toggleMic();
  await t.session.toggleMic();
  expect(t.state).toMatchObject({ activity: "idle", notice: expect.stringContaining("device busy") });
});

it("closes the microphone when the learner asks for the answer instead", async () => {
  const t = setup();
  const stop = vi.fn(async () => ({ wav: new Uint8Array(), seconds: 6 }));
  t.host.record = async () => ({ stop });
  t.change("orders.ts", orders);
  await t.session.toggleMic();
  await t.session.reveal();
  expect(stop).toHaveBeenCalledTimes(1);
  expect(t.state.lesson!.turns).toHaveLength(2);
});

it.each([["hidden", { visible: false }], ["left without a key", { hasKey: false }]])("closes the microphone when the panel is %s", async (_, change) => {
  const t = setup();
  const stop = vi.fn(async () => ({ wav: new Uint8Array([1]), seconds: 6 }));
  t.host.record = async (onLevel) => (onLevel(0.5), { stop });
  t.change("orders.ts", orders);
  await t.session.toggleMic();
  t.session.configure(change);
  expect(stop).toHaveBeenCalledTimes(1);
  expect(t.state).toMatchObject({ activity: "idle", lesson: { turns: [] } });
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

describe("a clip that is still being fetched", () => {
  function fetching() {
    const t = setup({ key: false });
    const deliver: ((audio: string) => void)[] = [];
    t.mentor.speak = () => new Promise((resolve) => deliver.push(resolve));
    t.change("orders.ts", orders);
    return { ...t, deliver, change: t.change };
  }

  it("stays quiet when sound is turned off, whoever asked for it", async () => {
    const asks = [(t: ReturnType<typeof fetching>) => t.session.submit("101"), (t: ReturnType<typeof fetching>) => t.session.hear()];
    for (const ask of asks) {
      const t = fetching();
      const asked = ask(t);
      await vi.waitUntil(() => t.deliver.length === 1);
      t.session.configure({ speakReplies: false });
      t.deliver[0]!("clip");
      await asked;
      expect(t.log.played).toEqual([]);
    }
  });

  it("gives way to a newer one, even if it arrives last", async () => {
    const t = fetching();
    const reply = t.session.submit("101");
    await vi.waitUntil(() => t.deliver.length === 1);
    const question = t.session.hear();
    t.deliver[1]!("question");
    t.deliver[0]!("reply");
    await Promise.all([reply, question]);
    expect(t.log.played).toEqual(["question"]);
  });

  it("replaces a loading question when the language changes", async () => {
    const t = fetching();
    const speak = vi.spyOn(t.mentor, "speak");
    const first = t.session.hear();
    t.session.configure({ language: "english" });
    const second = t.session.hear();
    expect(speak.mock.calls.map(([, language]) => language)).toEqual(["hinglish", "english"]);
    t.deliver[1]!("English");
    await second;
    t.deliver[0]!("Hinglish");
    await first;
    expect(t.log.played).toEqual(["English"]);
  });

  it("does not play over a recording", async () => {
    const t = fetching();
    t.session.configure({ hasKey: true });
    await t.session.toggleMic();
    const asked = t.session.hear();
    t.deliver[0]!("clip");
    await asked;
    expect(t.log.played).toEqual([]);
  });
});

it("plays the question on request even when replies are silent", async () => {
  const t = setup({ speak: false });
  t.change("orders.ts", orders);
  await t.session.hear();
  expect(t.log.played).toEqual(["UklGRg=="]);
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

it("leaves the next lesson's notice alone when a sandbox opens late", async () => {
  const t = setup({ key: false });
  let open!: () => void;
  t.host.openSandbox = () => new Promise((resolve) => (open = resolve));
  t.change("orders.ts", orders);
  t.change("payments.ts", read("payments.ts"));
  await t.session.submit("101");
  const opening = t.session.openSandbox();
  t.session.next();
  t.session.couldNotRead("busy");
  const { notice } = t.state;
  open();
  await opening;
  expect(notice).toBeDefined();
  expect(t.state.notice).toBe(notice);
});

describe("when Bulbul cannot speak", () => {
  it("says so if the learner asked to hear the question, until it works", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    server.fail("/text-to-speech", 402, 1);
    await t.session.hear();
    expect(t.state.notice).toMatch(/credits/);
    server.fail("/text-to-speech", 400, 1);
    await t.session.hear();
    expect(t.state.notice).toMatch(/Awaaz/);
    await t.session.hear();
    expect(t.state.notice).toBeUndefined();
    expect(t.log.played).toHaveLength(1);
  });

  it("reports a failed automatic voice request and keeps the written reply", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    server.fail("/text-to-speech", 402);
    await t.session.submit("101");
    expect(t.state.lesson!.turns).toHaveLength(2);
    expect(t.state.notice).toMatch(/credits/);
  });
});

it("explains a missing recorder in the learner's language", async () => {
  const t = setup();
  t.host.record = startRecording;
  t.change("orders.ts", orders);
  vi.stubEnv("PATH", "/nowhere");
  await t.session.toggleMic();
  expect(t.state).toMatchObject({ activity: "idle", notice: expect.stringMatching(/Tab tak type kar sakte ho/) });
  t.session.configure({ language: "english" });
  await t.session.toggleMic();
  expect(t.state.notice).toMatch(/You can type/);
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

it("says when a notice is about the key, so the panel can offer to fix it", async () => {
  const t = setup();
  t.change("a.ts", orders);
  server.fail("/v2/chat/completions", 401);
  await t.session.submit("101");
  expect(t.state).toMatchObject({ notice: expect.any(String), noticeAboutKey: true });
  t.session.configure({ hasKey: true });
  expect(t.state.noticeAboutKey).toBeFalsy();

  const offline = setup({ key: false });
  offline.change("a.ts", orders);
  await offline.session.toggleMic();
  expect(offline.state.noticeAboutKey).toBe(true);
  offline.host.openSandbox = () => Promise.reject(new Error("gone"));
  await offline.session.submit("101");
  await offline.session.openSandbox();
  expect(offline.state.notice).toMatch(/Sandbox/);
  expect(offline.state.noticeAboutKey).toBeFalsy();
});

it("takes away a picture of the problem once it is fixed", async () => {
  const t = setup({ key: false });
  const payments = read("payments.ts");
  t.change("payments.ts", payments);
  await t.session.submit("log");
  expect(t.state.lesson!.picture).toMatchObject({ kind: "path" });
  t.session.sandboxSaved(t.state.lesson!.id, payments.replace("catch (error) {}", "catch (error) { throw error }"));
  expect(t.state.lesson!.challenge!.status).toBe("fixed");
  expect(t.state.lesson!.picture).toBeUndefined();
});

it("asks Sarvam once when the speaker icon is pressed several times", async () => {
  const t = setup({ speak: false });
  t.change("a.ts", orders);
  const requests = () => server.calls.filter((c) => c.path === "/text-to-speech").length;
  await Promise.all([t.session.hear(), t.session.hear(), t.session.hear()]);
  expect([requests(), t.log.played.length]).toEqual([1, 1]);
  await t.session.hear();
  expect([requests(), t.log.played.length]).toEqual([2, 2]);

  // Muting drops the clip that is loading, so asking again has to fetch a new one.
  const dropped = t.session.hear();
  t.session.configure({ speakReplies: false });
  await Promise.all([dropped, t.session.hear()]);
  expect([requests(), t.log.played.length]).toEqual([4, 3]);
});

describe("a practice copy that can run", () => {
  const stock = read("stock.ts");
  const start = async (file = "stock.ts") => {
    const t = setup({ key: false });
    const runs: ((result: Simulation) => void)[] = [];
    t.host.verifyPractice = (finding) => {
      const exercise = exerciseFor(finding, (name) => name);
      return exercise && { exercise, result: new Promise((resolve) => runs.push(resolve)) };
    };
    t.change(file, stock);
    await t.session.submit("2");
    const save = (source: string) => t.session.sandboxSaved(t.state.lesson!.id, source);
    const finish = async (run: number, result: Simulation) => {
      runs[run]!(result);
      await Promise.resolve();
      return t.state.lesson!.challenge!;
    };
    return { t, runs, save, finish };
  };
  // Correct, but not a shape the syntax check knows.
  const variant = stock.slice(0, stock.indexOf("export async")) + `export async function buyLastItem(id: number) {
    const result = await db.product.updateMany({ where: { id, stock: { gt: 0 } }, data: { stock: { decrement: 1 } } });
    if (result.count === 0) return false;
    return true;
  }`;

  it("lets behaviour decide, with messages about the right exercise", async () => {
    const { t, save, finish } = await start();
    save(variant);
    expect(t.state.lesson!.challenge).toMatchObject({ status: "open", message: expect.stringContaining("buyers") });
    expect(await finish(0, "passed")).toMatchObject({ status: "fixed", message: expect.stringContaining("Har item") });
    expect(t.progress["race-condition"]!.status).toBe("practised");
  });

  it("stays open when the copy misbehaves or cannot run", async () => {
    const { t, save, finish } = await start();
    save(variant);
    expect(await finish(0, "incorrect")).toMatchObject({ status: "open", message: expect.stringContaining("updateMany") });
    save(variant);
    expect(await finish(1, "unsupported")).toMatchObject({ status: "open", message: expect.stringContaining("buyLastItem") });
    expect(t.progress["race-condition"]!.status).toBe("understood");
  });

  it("ignores a run that a newer save replaced, and does not run the unfixed code", async () => {
    const { t, runs, save, finish } = await start();
    save(variant);
    save(stock);
    expect(runs).toHaveLength(1);
    expect(await finish(0, "passed")).toMatchObject({ status: "still-there" });
    expect(t.progress["race-condition"]!.status).toBe("understood");
  });

  it.each(["incorrect", undefined] as const)("believes a fix to the original over an older practice run (%s)", async (earlier) => {
    const { t, save, finish } = await start();
    save(variant);
    if (earlier) await finish(0, earlier);
    t.change("stock.ts", stock.slice(0, stock.indexOf("export async")) + `export async function buyLastItem(id: number) {
      const result = await db.product.updateMany({ where: { id, stock: { gt: 0 } }, data: { stock: { decrement: 1 } } });
      return result.count === 1;
    }`);
    const fixed = { status: "fixed", message: "Ab update stock check karta hai." };
    expect(t.state.lesson!.challenge).toMatchObject(fixed);
    if (!earlier) expect(await finish(0, "incorrect")).toMatchObject(fixed);
  });

  it("uses only the syntax check for other files", async () => {
    const { t, runs, save } = await start("src/checkout.ts");
    save(variant);
    expect(runs).toHaveLength(0);
    expect(t.state.lesson!.challenge!.status).toBe("removed");
  });
});

it("credits an index lesson only when the schema shows the index", async () => {
  const t = setup({ key: false });
  const query = "export const history = (id) => prisma.order.findMany({ where: { customerId: id } });";
  const schema = (extra = "") => `model Order {\n  customerId String\n${extra}}`;
  const change = (text?: string) => t.session.fileChanged("a.ts", query, detect(query, "a.ts", text)!, text);
  change(schema());
  await t.session.submit("1000");
  for (const unclear of [undefined, "model Order {"]) {
    change(unclear);
    expect(t.progress["missing-index"]!.status).toBe("understood");
  }
  change(schema("  @@index([customerId])\n"));
  expect(t.progress["missing-index"]!.status).toBe("practised");
});

describe("recall", () => {
  /** Saved by a version that knew nothing about recall. */
  const saved: Progress = {
    "n-plus-one": { status: "practised", at: "2026-12-01T09:00:00.000Z", title: "N+1 query" },
    "written:stale-cache": { status: "understood", at: "2026-11-01T09:00:00.000Z", title: "Stale cache" },
  };
  const clock = (start: string) => {
    let at = new Date(start);
    return { now: () => at, set: (next: string) => void (at = new Date(next)) };
  };

  it("reloads the saved quiz in its own language and grades it offline only once", async () => {
    const { now, set } = clock("2026-12-01T09:00:00Z");
    const quiz = { question: "कौन सा menu?", options: ["पुराना", "नया"], correct: 0, reason: "Copy पुरानी है।" };
    const at = now().toISOString();
    const topics = [{ title: "Caching", language: "hindi", quiz, status: "met", at, recall: { at, step: 0 } }];
    const t = setup({ key: false, saved, topics, now });
    set("2026-12-06T09:00:00Z");
    t.session.render();
    expect(t.state.recall).toEqual({ title: "Caching" });
    t.session.startRecall();
    const shown = t.state.topicRecall!;
    expect(shown).toMatchObject({ title: "Caching", language: "hindi", quiz });
    expect(t.state.recall).toBeUndefined();
    t.session.startRecall();
    expect(t.state.topicRecall).toEqual(shown);
    const pick = (index: number, quizId = shown.quiz.quizId!) => t.session.reviews.pick({ type: "pickQuiz", index, quizId });
    await pick(1, "stale");
    for (const index of [-1, 0.5, 2]) await pick(index);
    expect(t.store.topics()).toEqual(topics);
    await Promise.all([pick(0), pick(1)]);
    t.session.render();
    expect(t.state.topicRecall?.quiz.picked).toEqual({ index: 0, right: true });
    expect(t.state.recall).toEqual({ title: "N+1 query" });
    expect(t.store.topics()).toEqual([{ ...topics[0], status: "understood", at: now().toISOString(), recall: { at: now().toISOString(), step: 1 } }]);
    const reload = setup({ key: false, topics: t.store.topics(), now });
    reload.session.render();
    expect(reload.state.progress).toEqual([{ title: "Caching", status: "understood" }]);
    expect(reload.state.recall).toBeUndefined();
    set("2026-12-09T09:00:00Z");
    reload.session.startRecall();
    expect(reload.state.topicRecall?.quiz).toMatchObject(quiz);
    expect(reload.state.topicRecall?.quiz.quizId).not.toBe(shown.quiz.quizId);
    await reload.session.reviews.forget();
    await reload.session.reviews.pick({ type: "pickQuiz", quizId: reload.state.topicRecall!.quiz.quizId!, index: 0 });
    reload.session.render();
    expect(reload.store.topics()).toBeUndefined();
    expect(reload.state.topicRecall).toBeUndefined();
    expect(server.calls).toEqual([]);
  });

  it("offers nothing until it is due", () => {
    const { now, set } = clock("2026-12-03T09:00:00Z");
    const t = setup({ key: false, saved, now });
    t.session.render();
    expect(t.state.recall).toBeUndefined();
    t.session.startRecall();
    expect(t.state.lesson).toBeUndefined();
    set("2026-12-04T09:00:00Z");
    t.session.render();
    expect(t.state).toMatchObject({ recall: { title: "N+1 query" }, waiting: 0 });
    expect(t.state.lesson).toBeUndefined();
  });

  it("asks about Halo's own code, grades it offline and goes away until later", async () => {
    const { now, set } = clock("2026-12-26T09:00:00Z");
    const t = setup({ key: false, saved, now });
    const highlight = vi.spyOn(t.host, "highlight");
    t.session.startRecall();
    expect(t.state.recall).toBeUndefined();
    expect(t.state.lesson).toMatchObject({ sample: expect.stringContaining("async function listPosts"), question: expect.stringContaining("100 posts") });

    await t.session.submit("101");
    expect(t.state.lesson!.turns[1]!.text).toMatch(/^Bilkul sahi/);
    expect(t.state.lesson!.picture).toBeDefined();
    expect(server.calls).toEqual([]);
    // There is no file behind it.
    expect(t.state.lesson!.challenge).toBeUndefined();
    await t.session.openSandbox();
    expect(t.log.sandboxes).toEqual([]);
    expect(highlight.mock.calls.every(([finding]) => finding === undefined)).toBe(true);

    const saveFinished = vi.spyOn(t.store, "saveFinished");
    t.session.next();
    expect(saveFinished).not.toHaveBeenCalled();
    expect([t.state.lesson, t.state.recall]).toEqual([undefined, undefined]);
    set("2027-01-02T09:00:00Z");
    t.session.render();
    expect(t.state.recall).toEqual({ title: "N+1 query" });
  });

  it("keeps the status and returns the next day when the learner has forgotten", async () => {
    const { now, set } = clock("2026-12-26T09:00:00Z");
    const t = setup({ key: false, saved, now });
    t.session.startRecall();
    await t.session.reveal();
    t.session.next();
    expect(t.state.recall).toBeUndefined();
    expect(t.progress["n-plus-one"]!.status).toBe("practised");
    set("2026-12-27T09:00:00Z");
    t.session.render();
    expect(t.state.recall).toBeDefined();
  });

  it("saves dates and a step, and nothing the learner wrote or read", async () => {
    const t = setup({ key: false, saved, now: clock("2026-12-26T09:00:00Z").now });
    t.session.startRecall();
    await t.session.submit("my private answer, so 101");
    expect(t.progress).toEqual({ ...saved, "n-plus-one": { ...saved["n-plus-one"], recall: { at: "2026-12-26T09:00:00.000Z", step: 2 } } });
  });

  it("stays on offer after a skip", () => {
    const t = setup({ key: false, saved, now: clock("2026-12-26T09:00:00Z").now });
    t.session.startRecall();
    t.session.next();
    expect(t.state.recall).toBeDefined();
    expect(t.progress).toBe(saved);
  });

  it("never gets in the way of a lesson, and a lesson never cuts a recall short", () => {
    const t = setup({ key: false, saved, now: clock("2026-12-26T09:00:00Z").now });
    t.change("payments.ts", read("payments.ts"));
    expect(t.state.recall).toBeUndefined();
    t.session.startRecall();
    expect(t.state.lesson!.title).toBe("Swallowed error");
    t.session.next();
    t.session.startRecall();
    t.change("orders.ts", orders);
    expect(t.state).toMatchObject({ waiting: 1, lesson: { sample: expect.any(String) } });
    t.session.next();
    expect(t.state.lesson).toMatchObject({ file: "orders.ts", sample: undefined });
  });
});
