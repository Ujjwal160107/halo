import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FixFeedback } from "../src/app/fix-feedback";
import { LiveLessons, type SavedWords, type WordStore } from "../src/app/live-lessons";
import { LiveWriter } from "../src/app/live-writer";
import { Mentor, type Sarvam } from "../src/app/mentor";
import { Session, type Host, type Store } from "../src/app/session";
import type { Finding } from "../src/core/concept";
import { flawIn, sourceOf } from "../src/core/live";
import type { Progress } from "../src/core/progress";
import { sampleFinding } from "../src/core/recall-samples";
import { conceptById, CONCEPTS, detect, lessonFor } from "../src/core/registry";
import { saysTheSame } from "../src/core/roman";
import { writtenFinding } from "../src/core/written";
import { SarvamError } from "../src/sarvam/client";
import type { Language, ViewState } from "../src/shared/view";

const read = (name: string) => readFileSync(new URL(`../examples/chai-store/src/services/${name}`, import.meta.url), "utf8");
const orders = read("orders.ts");
const payments = read("payments.ts");
const delivery = read("delivery.ts");
const payFixed = payments.replace("catch (error) {}", "catch (error) { throw error }");

const DRAFTS: Record<string, { question: string; explanation: string }> = {
  getRecentOrders: { question: "Say getRecentOrders loads 100 orders. How many queries run?", explanation: "101 queries run. findUnique runs again for every order." },
  chargeCustomer: { question: "Say gateway.charge fails. How does whoever called chargeCustomer find out?", explanation: "They never do. The empty catch drops the error." },
  getDeliveryTimes: { question: "Each request takes 200 ms. How many seconds does getDeliveryTimes need for 100 shops?", explanation: "20 seconds. The loop awaits every shop in turn." },
};
const HINDI = { question: "getRecentOrders 100 orders load करे, तो कितनी queries चलेंगी?", explanation: "101 queries चलेंगी। findUnique हर order के लिए चलता है।" };

afterEach(() => vi.useRealTimers());

/** Everything a workspace keeps, so a second session can stand in for a reloaded window. */
function disk() {
  let finished: string[] = [], written: Finding[] = [], words: SavedWords[] = [], progress: Progress = {};
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
  const store: Store & WordStore = {
    progress: () => progress, saveProgress: (p) => void (progress = p),
    finished: () => finished, saveFinished: (f) => void (finished = f),
    written: () => written, saveWritten: (w) => void (written = copy(w)),
    words: () => words, saveWords: (w) => void (words = copy(w)),
  };
  return store;
}

function setup({ store = disk(), key = true, language = "english" as Language, visible = true } = {}) {
  let state!: ViewState;
  const shown: string[] = [];
  const isDraft = (messages: { content: string }[]) => messages[0]!.content.includes("Reply with one JSON object");
  /** Which function each draft was about. */
  const asked: string[] = [];
  const model = {
    draft: async (code: string): Promise<string> => JSON.stringify(DRAFTS[Object.keys(DRAFTS).find((name) => code.includes(name))!]),
    reply: async () => "Not quite. 101 queries run, because findUnique runs for every order.",
    check: async (_state: any, options: string[]) => ({ choice: options[0]!, confidence: 0.95 }),
  };
  const sarvam = {
    chat: vi.fn(async (messages: { content: string }[]) => {
      if (!isDraft(messages)) return model.reply();
      asked.push(/(?:async )?function (\w+)/.exec(messages[1]!.content)?.[1] ?? "?");
      return model.draft(messages[1]!.content);
    }),
    choose: vi.fn(async (value: unknown, _: string, criteria: Record<string, string>) => model.check(value, Object.keys(criteria))),
    toRoman: vi.fn(async (text: string) => `Roman: ${text}`),
    speak: vi.fn(async () => "clip"),
  } as unknown as Sarvam;
  const host: Host = {
    render: (s) => { state = structuredClone(s); if (s.lesson && shown.at(-1) !== s.lesson.question) shown.push(s.lesson.question); },
    level: () => {}, play: () => {}, silence: () => {}, highlight: () => {},
    openSandbox: async () => {}, record: async () => { throw new Error("not used"); },
  };
  const connected = () => (key ? sarvam : undefined);
  const session = new Session(host, new Mentor(connected), store, { language, speakReplies: false, hasKey: key, visible }, new LiveLessons(new LiveWriter(connected), store), new FixFeedback(connected));
  const change = (file: string, source: string) => session.fileChanged(file, source, detect(source, file)!);
  const ready = () => vi.waitFor(() => expect(state.lesson && !state.lesson.preparing).toBe(true));
  return { session, store, sarvam, model, asked, shown, change, ready, get state() { return state; } };
}

/** A promise the test settles when it likes. */
function later<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

const builtInQuestion = (source: string, file: string, language: Language = "english") => lessonFor(detect(source, file)![0]!, language).question.text;

describe("a live lesson", () => {
  it("shows that Halo is looking, then asks about this code", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    expect(t.state.lesson).toMatchObject({ preparing: true, question: expect.stringMatching(/^Looking at the code/), answered: false });
    await t.ready();
    expect(t.state.lesson!.question).toBe(DRAFTS.getRecentOrders!.question);
    // Grading, the picture and the fix are still computed.
    await t.session.submit("1");
    expect(t.state.lesson).toMatchObject({ picture: { kind: "calls" }, challenge: { status: "ready" }, status: "met" });
    await t.session.submit("101");
  });

  it("cannot be answered before there is a question", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    await Promise.all([t.session.submit("101"), t.session.reveal(), t.session.hear(), t.session.toggleMic()]);
    expect(t.state.lesson!.turns).toEqual([]);
    expect(t.state.activity).toBe("idle");
    expect(t.sarvam.speak).not.toHaveBeenCalled();
  });

  it("writes Hinglish in Devanagari to say, and Roman to read", async () => {
    const t = setup({ language: "hinglish" });
    t.model.draft = async () => JSON.stringify(HINDI);
    t.change("orders.ts", orders);
    await t.ready();
    expect(t.state.lesson!.question).toBe(`Roman: ${HINDI.question}`);
    await t.session.hear();
    expect(t.sarvam.speak).toHaveBeenCalledWith(HINDI.question, "hi-IN");
  });

  it("shows the Roman text the model wrote itself, when it says the same", async () => {
    const t = setup({ language: "hinglish" });
    const roman = { question_roman: "getRecentOrders 100 orders load kare, toh kitni queries chalengi?", explanation_roman: "101 queries chalengi. findUnique har order ke liye chalta hai." };
    t.model.draft = async () => JSON.stringify({ ...HINDI, ...roman });
    t.change("orders.ts", orders);
    await t.ready();
    expect(t.store.words()[0]).toMatchObject({ question: { text: roman.question_roman, speech: HINDI.question }, explanation: { text: roman.explanation_roman } });
    expect(t.sarvam.toRoman).not.toHaveBeenCalled();
  });

  it("uses Transliterate for only the part whose Roman text differs", async () => {
    const t = setup({ language: "hinglish" });
    t.model.draft = async () => JSON.stringify({ ...HINDI, question_roman: "getRecentOrders 1000 orders load kare, toh kitni queries chalengi?", explanation_roman: "101 queries chalengi. findUnique har order ke liye chalta hai." });
    t.change("orders.ts", orders);
    await t.ready();
    expect(t.state.lesson!.question).toBe(`Roman: ${HINDI.question}`);
    expect(t.sarvam.toRoman).toHaveBeenCalledOnce();
  });

  it("is labelled, and built-in words are not", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    expect(t.state.lesson!.live).toBe(false);
    await t.ready();
    expect(t.state.lesson!.live).toBe(true);
    t.session.configure({ language: "hindi" });
    expect(t.state.lesson!.live).toBe(false);
    const offline = setup({ key: false });
    offline.change("orders.ts", orders);
    expect(offline.state.lesson!.live).toBe(false);
  });

  it("uses the built-in lesson at once without a key", () => {
    const t = setup({ key: false });
    t.change("orders.ts", orders);
    expect(t.state.lesson!.question).toBe(builtInQuestion(orders, "orders.ts"));
    expect(t.shown).toHaveLength(1);
    expect(t.sarvam.chat).not.toHaveBeenCalled();
  });

  it("tries twice, then uses the built-in lesson when the check refuses", async () => {
    const t = setup();
    t.model.check = async () => ({ choice: "wrong", confidence: 0.9 });
    t.change("orders.ts", orders);
    await t.ready();
    expect(t.state.lesson!.question).toBe(builtInQuestion(orders, "orders.ts"));
    expect(t.asked).toHaveLength(2);
    expect(t.store.words()).toEqual([]);
    expect(t.state.notice).toBeUndefined();
  });

  it("uses the built-in lesson when writing is slow, and never swaps the question afterwards", async () => {
    vi.useFakeTimers();
    const t = setup();
    const slow = later<string>();
    t.model.draft = () => slow.promise;
    t.change("orders.ts", orders);
    await vi.advanceTimersByTimeAsync(3900);
    expect(t.state.lesson!.preparing).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    const question = builtInQuestion(orders, "orders.ts");
    expect(t.state.lesson).toMatchObject({ preparing: false, question });
    slow.resolve(JSON.stringify(DRAFTS.getRecentOrders));
    await vi.advanceTimersByTimeAsync(100);
    t.session.render();
    expect(t.state.lesson!.question).toBe(question);
    // Nobody was waiting, so the check was not paid for.
    expect(t.sarvam.choose).not.toHaveBeenCalled();
  });

  it.each([["credits", /credits/], ["offline", undefined]] as const)("uses the built-in lesson when Sarvam fails: %s", async (failure, notice) => {
    const t = setup();
    t.model.draft = async () => { throw new SarvamError(failure, "no"); };
    t.change("orders.ts", orders);
    await t.ready();
    expect(t.state.lesson!.question).toBe(builtInQuestion(orders, "orders.ts"));
    if (notice) expect(t.state).toMatchObject({ notice: expect.stringMatching(notice), noticeAboutKey: true });
    else expect(t.state.notice).toBeUndefined();
  });

  it("writes a recall question the same way", async () => {
    const t = setup();
    t.store.saveProgress({ "n-plus-one": { status: "understood", at: "2020-01-01T00:00:00Z", title: "N+1 query" } });
    t.model.draft = async () => JSON.stringify({ question: "Say listPosts loads 100 posts. How many queries run?", explanation: "101 queries run." });
    t.session.startRecall();
    await t.ready();
    expect(t.state.lesson).toMatchObject({ question: expect.stringContaining("listPosts"), sample: expect.any(String) });
  });
});

describe("work that is no longer wanted", () => {
  const slowly = (options = {}) => {
    const t = setup(options);
    const drafts: ReturnType<typeof later<string>>[] = [];
    t.model.draft = () => { const draft = later<string>(); drafts.push(draft); return draft.promise; };
    return { ...t, drafts, get state() { return t.state; } };
  };

  it("is dropped when the learner moves on", async () => {
    const t = slowly();
    t.change("orders.ts", orders);
    t.change("payments.ts", payments);
    t.session.next();
    t.drafts[0]!.resolve(JSON.stringify(DRAFTS.getRecentOrders));
    await settle();
    expect(t.state.lesson).toMatchObject({ title: "Swallowed error", preparing: true });
    t.drafts[1]!.resolve(JSON.stringify(DRAFTS.chargeCustomer));
    await t.ready();
    expect(t.state.lesson!.question).toBe(DRAFTS.chargeCustomer!.question);
    expect(t.sarvam.choose).toHaveBeenCalledOnce();
  });

  it("starts again when the code or the language changes, but not when the lines only move", async () => {
    const t = slowly();
    t.change("orders.ts", orders);
    t.change("orders.ts", "\n\n" + orders);
    expect(t.drafts).toHaveLength(1);
    t.change("orders.ts", orders.replace("rows.push", "rows.unshift"));
    expect(t.drafts).toHaveLength(2);
    t.session.configure({ language: "hindi" });
    expect(t.drafts).toHaveLength(3);
    expect(t.state.lesson!.question).toMatch(/^Code देख रहा हूँ/);
    for (const draft of t.drafts.slice(0, 2)) draft.resolve(JSON.stringify(DRAFTS.getRecentOrders));
    await settle();
    expect(t.state.lesson!.preparing).toBe(true);
    t.drafts[2]!.resolve(JSON.stringify(HINDI));
    await t.ready();
    expect(t.state.lesson!.question).toBe(HINDI.question);
  });

  it("is dropped with the lesson when the problem is fixed first", async () => {
    const t = slowly();
    t.change("payments.ts", payments);
    t.change("payments.ts", payFixed);
    expect(t.state.lesson).toBeUndefined();
    t.drafts[0]!.resolve(JSON.stringify(DRAFTS.chargeCustomer));
    await settle();
    expect(t.state.lesson).toBeUndefined();
    // They never saw the question, so it says nothing about them.
    expect(t.state.progress).toEqual([]);
  });

  it("is dropped when the agent starts again, and the lesson waits its turn", async () => {
    const t = slowly();
    t.change("orders.ts", orders);
    t.session.agentIs("working");
    t.drafts[0]!.resolve(JSON.stringify(DRAFTS.getRecentOrders));
    await settle();
    expect([t.state.lesson, t.state.waiting]).toEqual([undefined, 1]);
    expect(t.sarvam.choose).not.toHaveBeenCalled();
    t.session.agentIs("ready");
    expect(t.state.lesson!.preparing).toBe(true);
  });

  it("is never started while the panel is closed", async () => {
    const t = setup({ visible: false });
    t.change("orders.ts", orders);
    expect(t.state.lesson!.preparing).toBe(true);
    expect(t.asked).toEqual([]);
    t.session.configure({ visible: true });
    await t.ready();
    expect(t.state.lesson!.question).toBe(DRAFTS.getRecentOrders!.question);
  });
});

describe("a question on screen", () => {
  it("stays the same through edits, unless its facts change", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    await t.ready();
    t.change("orders.ts", orders.replace("rows.push", "rows.unshift"));
    expect(t.state.lesson!.question).toBe(DRAFTS.getRecentOrders!.question);
    // Now there are two queries per order, so 101 would be graded as right for the wrong code.
    t.change("orders.ts", orders.replace("    rows.push", "    await db.shop.findUnique({ where: { id: order.shopId } });\n    rows.push"));
    expect(t.state.lesson!.question).toBe("How many queries run when this loads 100 orders?");
    expect(t.asked).toHaveLength(1);
  });

  it("explains an edited function with the computed words", async () => {
    const t = setup();
    t.model.reply = async () => "It is 250.";
    t.change("orders.ts", orders);
    await t.ready();
    t.change("orders.ts", orders.replace("rows.push", "rows.unshift"));
    await t.session.submit("1");
    expect(t.state.lesson!.turns[1]!.text).toContain("Inside the loop, findUnique runs a separate query");
  });

  it("turns into the built-in one in a new language, and back again", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    await t.ready();
    t.session.configure({ language: "hindi" });
    expect(t.state.lesson!.question).toBe(builtInQuestion(orders, "orders.ts", "hindi"));
    await t.session.submit("१०१");
    expect(t.state.lesson!.status).toBe("understood");
    t.session.configure({ language: "english" });
    expect(t.state.lesson!.question).toBe(DRAFTS.getRecentOrders!.question);
    expect(t.asked).toHaveLength(1);
  });
});

describe("writing ahead", () => {
  it("writes only the next lesson, once this one is answered", async () => {
    const t = setup();
    for (const [file, source] of [["orders.ts", orders], ["payments.ts", payments], ["delivery.ts", delivery]] as const) t.change(file, source);
    await t.ready();
    expect(t.asked).toEqual(["getRecentOrders"]);
    await t.session.submit("101");
    await vi.waitFor(() => expect(t.store.words()).toHaveLength(2));
    t.session.render();
    expect(t.asked).toEqual(["getRecentOrders", "chargeCustomer"]);
    t.session.next();
    // It was ready, so there was nothing to wait for.
    expect(t.state.lesson).toMatchObject({ preparing: false, question: DRAFTS.chargeCustomer!.question });
    expect(t.asked).toHaveLength(2);
  });

  it("joins a lesson that is still being written, and does not pay for a refused one again", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    t.change("payments.ts", payments);
    await t.ready();
    const draft = later<string>();
    t.model.draft = () => draft.promise;
    await t.session.submit("101");
    t.session.next();
    expect(t.state.lesson).toMatchObject({ title: "Swallowed error", preparing: true });
    draft.resolve(JSON.stringify({ ...DRAFTS.chargeCustomer, explanation: "It fails 77 times." }));
    await t.ready();
    expect(t.state.lesson!.question).toBe(builtInQuestion(payments, "payments.ts"));
    expect(t.asked).toEqual(["getRecentOrders", "chargeCustomer", "chargeCustomer"]);
    t.session.render();
    expect(t.asked).toHaveLength(3);
  });

  it("waits while the agent is working", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    t.change("payments.ts", payments);
    await t.ready();
    t.session.agentIs("working");
    await t.session.submit("101");
    await settle();
    expect(t.asked).toEqual(["getRecentOrders"]);
  });
});

describe("after the window reloads", () => {
  it("does not pay again for the same code", async () => {
    const store = disk();
    const first = setup({ store });
    first.change("orders.ts", orders);
    await first.ready();
    // Only a fingerprint of the code is kept.
    expect(JSON.stringify(store.words())).not.toContain("take: limit");

    const second = setup({ store });
    second.change("orders.ts", orders);
    expect(second.state.lesson).toMatchObject({ preparing: false, question: DRAFTS.getRecentOrders!.question });
    expect(second.asked).toEqual([]);

    const edited = setup({ store });
    edited.change("orders.ts", orders.replace("rows.push", "rows.unshift"));
    expect(edited.state.lesson!.preparing).toBe(true);
    await edited.ready();
    expect(store.words()).toHaveLength(1);
  });

  it("keeps a bounded number of lessons", async () => {
    const store = disk();
    const lessons = new LiveLessons({ write: async (finding) => lessonFor(finding, "english") }, store);
    for (let i = 0; i < 70; i++) await lessons.write({ ...sampleFinding("n-plus-one"), id: String(i) }, "english");
    expect(store.words()).toHaveLength(60);
    expect(lessons.saved({ ...sampleFinding("n-plus-one"), id: "69" }, "english")).toBeDefined();
  });

  const source = "export async function getPrice(id) {\n  return redis.get(id);\n}\n";
  const line = { text: "What does the user see?", speech: "What does the user see?" };
  const written = writtenFinding(
    { file: "price.ts", source, regions: [{ from: 1, to: 3 }] },
    { title: "Stale cache", question: line, explanation: line, facts: ["It can be old."], note: "old", quote: "return redis.get(id);" },
  )!;

  it("still has the lesson from the agent's work, until its code changes or it is finished", () => {
    const store = disk();
    setup({ store }).session.add(written);
    const reloaded = (now?: string) => {
      const t = setup({ store });
      t.session.restore(store.written().map((finding) => ({ finding, source: now })));
      return t;
    };
    const moved = reloaded("// moved\n" + source);
    expect(moved.state.lesson).toMatchObject({ title: "Stale cache", line: 3 });
    expect(moved.sarvam.chat).not.toHaveBeenCalled();
    moved.session.next();
    expect(store.written()).toEqual([]);

    for (const now of [source.replace("get(id)", "get(key)"), undefined]) {
      const other = disk();
      other.saveWritten([written]);
      const t = setup({ store: other });
      t.session.restore([{ finding: written, source: now }]);
      expect(t.state.lesson).toBeUndefined();
      expect(other.written()).toEqual([]);
    }
  });
});

describe("replies", () => {
  const answered = async (answer: string, prepare: (t: ReturnType<typeof setup>) => void = () => {}) => {
    const t = setup({ key: true });
    t.change("orders.ts", orders);
    await t.ready();
    prepare(t);
    await t.session.submit(answer);
    return t.state.lesson!.turns[1]!.text;
  };
  const builtIn = /^(Good guess|Half right|No problem)/;

  it.each(["1", "100", "I don't know"])("are written for %s too", async (answer) => {
    expect(await answered(answer)).toMatch(/^Not quite\. 101/);
  });
  it.each([
    ["agrees with the mistake", (t: ReturnType<typeof setup>) => void (t.model.check = async (_, options) => ({ choice: options.includes("endorses") ? "endorses" : options[0]!, confidence: 0.9 }))],
    ["passes with little confidence", (t: ReturnType<typeof setup>) => void (t.model.check = async (_, options) => ({ choice: options[0]!, confidence: 0.7 }))],
    ["leaves out the answer", (t: ReturnType<typeof setup>) => void (t.model.reply = async () => "Not quite, look at the loop.")],
    ["adds a number", (t: ReturnType<typeof setup>) => void (t.model.reply = async () => "Not quite. 101 queries, which takes 900 ms.")],
    ["points at a line number", (t: ReturnType<typeof setup>) => void (t.model.reply = async () => "Not quite. 101 queries, see line 5.")],
  ])("fall back when one %s", async (_, prepare) => {
    expect(await answered("1", prepare)).toMatch(builtIn);
  });
  it("fall back when they take too long", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    await t.ready();
    vi.useFakeTimers();
    t.model.reply = () => new Promise(() => {});
    const said = t.session.submit("1");
    await vi.advanceTimersByTimeAsync(1600);
    await said;
    expect(t.state.lesson!.turns[1]!.text).toMatch(builtIn);
    expect(t.state.notice).toBeUndefined();
  });
  it("leave how to add an index to code", async () => {
    const finding = sampleFinding("missing-index");
    const lesson = lessonFor(finding, "english");
    const t = setup();
    const answer = async (reply: string) => {
      t.model.reply = async () => reply;
      return (await new Mentor(() => t.sarvam).answer({ finding, lesson, language: "english" }, "10")).line.text;
    };
    expect(await answer("Not quite. It may check all 1000 rows.")).toBe(`Not quite. It may check all 1000 rows. ${lesson.fix!.speech}`);
    expect(await answer("Not quite. It may check all 1000 rows. After the migration, add an index.")).toMatch(/^Good guess/);
    const { content } = (t.sarvam.chat as any).mock.calls.at(-1)[0][0];
    expect(content).not.toMatch(/migration/);
  });
});

describe("Roman text for a reply", () => {
  const speech = "नहीं, 101 queries चलेंगी, क्योंकि findUnique हर order के लिए चलता है।";
  const answer = async (roman: string) => {
    const t = setup();
    const order: string[] = [];
    t.model.reply = async () => (order.push("chat"), order.length === 1 ? speech : roman);
    const finding = detect(orders, "orders.ts")![0]!;
    const { line } = await new Mentor(() => t.sarvam).answer({ finding, lesson: lessonFor(finding, "hinglish"), language: "hinglish" }, "1", (said) => void order.push(`voice: ${said}`));
    return { line, order };
  };
  it("is asked for only after the voice has its words", async () => {
    const roman = "Nahi, 101 queries chalengi, kyunki findUnique har order ke liye chalta hai.";
    expect(await answer(roman)).toEqual({ line: { text: roman, speech }, order: ["chat", `voice: ${speech}`, "chat"] });
  });
  it("comes from Transliterate when the model changed something", async () => {
    expect((await answer("101 queries chalengi, kyunki findUnique har order ke liye chalta hai.")).line.text).toBe(`Roman: ${speech}`);
  });
});

describe("Roman text", () => {
  const speech = "अगर कोई title में ' OR '1'='1 लिख दे और 100 rows हों, तो searchBooks error नहीं देगा।";
  const roman = "Agar koi title mein ' OR '1'='1 likh de aur 100 rows hon, toh searchBooks error nahi dega.";
  it("that says the same is accepted", () => expect(saysTheSame(roman, speech)).toBe(true));
  it.each([
    ["another number", roman.replace("100", "1000")],
    ["another name", roman.replace("searchBooks", "findBooks")],
    ["other input", roman.replace("'1'='1", "1=1")],
    ["no \"not\"", roman.replace(" nahi", "")],
    ["missing words", "title ' OR '1'='1 100 rows searchBooks error nahi"],
    ["Devanagari left in it", roman.replace("koi", "कोई")],
  ])("with %s is refused", (_, changed) => expect(saysTheSame(changed, speech)).toBe(false));
});

describe("the rules code checks", () => {
  const flaw = (id: string, language: Language, draft: { question: string; explanation: string }) => {
    const finding = sampleFinding(id);
    return flawIn(draft, lessonFor(finding, language), finding, conceptById(finding.conceptId), language);
  };
  const good = { question: "Say listPosts loads 100 posts. How many queries run?", explanation: "101 queries run." };

  it("accepts a good draft", () => expect(flaw("n-plus-one", "english", good)).toBeUndefined());
  it.each([
    ["a number from nowhere", { ...good, explanation: "101 queries, about 900 ms." }],
    ["a missing amount", { ...good, question: "How many queries does listPosts run?" }],
    ["the answer in the question", { ...good, question: "listPosts runs 101 queries. How many queries is that for 100 posts?" }],
    ["the concept named in the question", { ...good, question: "For 100 posts, how many queries does this N+1 query run?" }],
    ["no answer in the explanation", { ...good, explanation: "One for every post." }],
    ["the wrong language", { ...good, explanation: "101 queries चलेंगी।" }],
    // Real drafts from 27 December.
    ["not one question", { ...good, question: "How many queries run when listPosts loads 100 posts? What is the total number of queries for 100 posts?" }],
    ["not one question", { ...good, question: "How many queries run when listPosts loads 100 posts, and how many is that?" }],
    ["a different kind of question", { ...good, question: "Someone opens the blog. Why do so many queries run for 100 posts?" }],
    ["a different kind of question", { ...good, question: "Someone opens the blog with 100 posts. Will it run many queries?" }],
    ["a different count", { ...good, question: "Three people open the blog with 100 posts. How many queries run?" }],
    ["a different unit", { ...good, question: "Someone opens the blog with 100 posts. How many seconds do they wait?" }],
    ["a hint in the question", { ...good, question: "The loop in listPosts goes over 100 posts. How many queries run?" }],
    ["a hint in the question", { ...good, question: "Something is wrong when listPosts loads 100 posts. How many queries run?" }],
    ["a name that is not in the code", { ...good, question: "Someone opens blogHome and listPosts loads 100 posts. How many queries run?" }],
  ])("refuses %s", (reason, draft) => expect(flaw("n-plus-one", "english", draft)).toBe(reason));

  it("refuses wrong lessons that Prism approved", () => {
    expect(flaw("missing-index", "hindi", {
      question: "booking table में 1000 rows हैं और guestId पर index नहीं है। Database को ज़्यादा से ज़्यादा कितनी rows देखनी पड़ सकती हैं?",
      explanation: "Database को सारी 1000 rows देखनी पड़ सकती हैं। Migration के बाद @@index([guestId]) जोड़ने से database सीधा exact matches तक जा सकता है।",
    })).toBe("its own fix");
    expect(flaw("swallowed-error", "hinglish", {
      question: "अगर try के अंदर कुछ fail हो जाए, तो sendInvite चलाने वाले को कैसे पता चलेगा?",
      explanation: "पता ही नहीं चलेगा। इसलिए line 5 के बाद execution आगे बढ़ता है।",
    })).toBe("a line number");
  });
  it("accepts scenes from the learner's app", () => {
    // Real drafts from 27 December.
    expect(flaw("sequential-requests", "english", {
      question: "In the app, a user searches for weather and loadForecasts sends a request for each city. One request takes 200 ms. How many seconds does the user wait for 100 cities?",
      explanation: "The user waits 20 seconds. The code runs requests one at a time.",
    })).toBeUndefined();
    expect(flaw("missing-idempotency", "hindi", {
      question: "कोई एक बार payForTicket चलाता है। पहली request Stripe तक पहुँच जाती है, पर जवाब रास्ते में खो जाता है, इसलिए यह code दोबारा try करता है। Stripe कितने charges बना सकता है?",
      explanation: "2 charges बन सकते हैं। retry में idempotency key नहीं भेजी जाती।",
    })).toBeUndefined();
  });
  it("refuses a piece of an English fact inside Hindi", () => {
    expect(flaw("missing-idempotency", "hindi", {
      question: "पहली request Stripe तक पहुँचती है, पर जवाब खो जाता है और code दोबारा चलता है। Stripe कितने charges बना सकता है?",
      explanation: "2 charges बन सकते हैं। retry sends no idempotency key, इसलिए Stripe इसे नई request मानता है।",
    })).toBe("the wrong language");
  });
  it.each(CONCEPTS.flatMap(({ id }) => (["english", "hindi", "hinglish"] as const).map((language) => [id, language] as const)))(
    "let the built-in words for %s in %s through",
    (id, language) => {
      const lesson = lessonFor(sampleFinding(id), language === "hinglish" ? "hindi" : language);
      expect(flaw(id, language, { question: lesson.question.text, explanation: sourceOf(lesson).answer })).toBeUndefined();
    },
  );
  it("keeps तुम, and allows अपने आप", () => {
    const question = "listPosts 100 posts load करे, तो कितनी queries चलेंगी?";
    expect(flaw("n-plus-one", "hindi", { question, explanation: "आपके code में 101 queries चलेंगी।" })).toBe("the wrong language");
    expect(flaw("n-plus-one", "hindi", { question, explanation: "101 queries अपने आप चलेंगी।" })).toBeUndefined();
  });
  it("keeps the input the picture shows", () => {
    const explanation = "Every row matches.";
    expect(flaw("sql-injection", "english", { question: "What if someone types a quote into title?", explanation })).toBe("a different input from the picture");
    expect(flaw("sql-injection", "english", { question: "What does searchBooks return if title is ' OR '1'='1?", explanation })).toBeUndefined();
  });
});
