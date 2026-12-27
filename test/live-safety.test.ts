import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveWriter } from "../src/app/live-writer";
import type { Sarvam } from "../src/app/mentor";
import { checkFix, detect, lessonFor } from "../src/core/registry";
import { saysTheSame } from "../src/core/roman";
import { sampleFinding } from "../src/core/recall-samples";
import { writtenFinding } from "../src/core/written";
import { TopicPicker } from "../src/extension/topic-picker";
import { guarded, SarvamClient, SarvamError } from "../src/sarvam/client";
import type { ChatView, Language } from "../src/shared/view";
import { fakeSarvam } from "./fake-sarvam";
import { builtInQuestion, delivery, disk, DRAFTS, later, orders, ORDERS_QUESTION, payments, settle, setup } from "./live-setup";

afterEach(() => vi.useRealTimers());

const twoQueries = orders.replace("    rows.push", "    await db.shop.findUnique({ where: { id: order.shopId } });\n    rows.push");

describe("chat text after consent is withdrawn", () => {
  const picking = async () => {
    const server = await fakeSarvam();
    let consent = true;
    let last: ChatView | undefined;
    const chats = [{ id: "codex/1", source: "codex" as const, labels: ["Redis"], modified: 1 }];
    const picker = new TopicPicker(
      "/p", () => true,
      (allowed) => new SarvamClient({ apiKey: "k", baseUrl: server.url, retryDelayMs: 100, fetch: guarded(allowed) }),
      () => "english", (state) => void (last = state),
      async (_, __, ___, ____, samples) => (samples?.set("codex/1", "Redis for the cafe menu"), { chats: structuredClone(chats), suggested: undefined }),
      () => consent,
    );
    const withdraw = () => { picker.resetDiscovery(); consent = false; };
    return { server, picker, withdraw, allow: () => void (consent = true), get last() { return last; } };
  };
  const CHAT = "/v2/chat/completions";

  it("is not sent again after a 503, while finding topics or explaining one", async () => {
    const t = await picking();
    t.server.fail(CHAT, 503, 1);
    const scan = t.picker.refresh(true);
    await vi.waitFor(() => expect(t.server.calls).toHaveLength(1), { interval: 5 });
    t.withdraw();
    await scan;
    expect(t.server.calls).toHaveLength(1);

    t.allow();
    t.server.replies[CHAT] = { choices: [{ message: { content: '["Redis"]' } }] };
    // What was blocked was not a result, so it is not remembered as one.
    await t.picker.refresh(true);
    expect(t.server.calls).toHaveLength(2);
    t.server.fail(CHAT, 503, 1);
    const explaining = t.picker.explain("codex/1", "Redis");
    await vi.waitFor(() => expect(t.server.calls).toHaveLength(3), { interval: 5 });
    t.withdraw();
    await explaining;
    expect(t.server.calls).toHaveLength(3);
    await t.server.close();
  });

  it("is still sent again after a 503 when nothing changed", async () => {
    const t = await picking();
    t.server.fail(CHAT, 503, 1);
    t.server.replies[CHAT] = { choices: [{ message: { content: '["Redis"]' } }] };
    await t.picker.refresh(true);
    expect(t.server.calls).toHaveLength(2);
    expect(t.last).toMatchObject({ status: "ready", chats: [{ labels: ["Redis"] }] });
    await t.server.close();
  });

  it("keeps a search that a newer scan of the same text joined", async () => {
    const t = await picking();
    t.server.fail(CHAT, 503, 1);
    t.server.replies[CHAT] = { choices: [{ message: { content: '["cafe menu"]' } }] };
    const first = t.picker.refresh(true);
    await vi.waitFor(() => expect(t.server.calls).toHaveLength(1), { interval: 5 });
    await Promise.all([first, t.picker.refresh(true)]);
    expect(t.last).toMatchObject({ chats: [{ labels: ["cafe menu"] }] });
    await t.server.close();
  });
});

describe("a workspace that is not trusted", () => {
  it("gets built-in words at once, sends nothing, and starts when trust is granted", async () => {
    const t = setup({ trusted: false });
    for (const [file, source] of [["orders.ts", orders], ["payments.ts", payments]] as const) t.change(file, source);
    expect(t.state.lesson).toMatchObject({ preparing: false, question: builtInQuestion(orders, "orders.ts") });
    expect(t.state.hasKey).toBe(true);
    expect(t.state.notice).toBeUndefined();
    // A reply the learner asked for is still written.
    await t.session.submit("1");
    expect(t.state.lesson!.turns[1]!.text).toMatch(/^Not quite/);
    expect(t.asked).toEqual([]);
    t.session.configure({ trusted: true });
    await vi.waitFor(() => expect(t.asked).toEqual(["chargeCustomer"]));
  });
});

describe("what a workspace keeps of an agent's lesson", () => {
  const source = [...Array.from({ length: 20 }, (_, i) => `// line ${i}`), 'const password = "hunter2hunter2";', "return redis.get(id);", 'connect({ token: "abcdef123456" });'].join("\n");
  const line = { text: "What does the user see?", speech: "What does the user see?" };
  const lesson = (quote: string) => writtenFinding(
    { file: "price.ts", source, regions: [{ from: 1, to: 30 }] },
    { title: "Stale cache", question: line, explanation: line, facts: ["It can be old."], note: "old", quote },
  )!;

  it("is never the code around it", () => {
    const store = disk();
    setup({ store }).session.add(lesson("return redis.get(id);"));
    expect(store.written()).toHaveLength(1);
    expect(JSON.stringify(store.written())).not.toMatch(/hunter2|abcdef123456|line 19/);
    const reloaded = setup({ store });
    reloaded.session.restore([{ saved: store.written()[0]!, source: `// new\n${source}` }]);
    expect(reloaded.state.lesson).toMatchObject({ title: "Stale cache", line: 23 });
  });

  it("is nothing at all when the quoted line holds a secret", () => {
    const store = disk();
    const t = setup({ store });
    t.session.add(lesson('const password = "hunter2hunter2";'));
    expect(t.state.lesson!.title).toBe("Stale cache");
    expect(store.written()).toEqual([]);
  });

  it("is dropped when the code around it changed, or when an older version saved it", () => {
    const store = disk();
    const finding = lesson("return redis.get(id);");
    setup({ store }).session.add(finding);
    const [saved] = store.written();
    for (const waiting of [{ saved: saved!, source: source.replace("line 19", "changed") }, { saved: finding as never, source }]) {
      const t = setup({ store });
      t.session.restore([waiting]);
      expect(t.state.lesson).toBeUndefined();
      expect(store.written()).toEqual([]);
      store.saveWritten([saved!]);
    }
  });

  it("does not include SQL text in the words saved for a lesson", async () => {
    const store = disk();
    store.saveWords([{ id: "sql-injection|a.ts|f|SELECT 'hunter2'|english", basis: "x", question: line, explanation: line }]);
    const t = setup({ store });
    t.model.draft = async () => JSON.stringify({ question: "Someone fills in the form. What does findUser return for ' OR '1'='1?", explanation: "Every row matches." });
    t.change("users.ts", "async function findUser(email) { return db.query(`SELECT * FROM users WHERE pin = 'hunter2' AND email = '${email}'`); }");
    await t.ready();
    expect(store.words()).toHaveLength(1);
    expect(JSON.stringify(store.words())).not.toContain("hunter2");
  });
});

describe("a question that one number settles", () => {
  const ask = async (id: string, language: Language, draft: Record<string, string>) => {
    const finding = sampleFinding(id);
    const lesson = lessonFor(finding, language);
    const checked: any[] = [];
    const sarvam = {
      chat: async () => JSON.stringify(draft),
      choose: async (state: unknown) => (checked.push(state), { choice: "right", confidence: 0.95 }),
      toRoman: async (text: string) => `Roman: ${text}`,
    } as unknown as Sarvam;
    return { words: await new LiveWriter(() => sarvam).write(finding, language), lesson, checked };
  };
  const explanation = "101 queries run.";

  it.each([
    ["asks for something else", "Someone opens the blog. How many queries run inside listPosts after the first one for 100 posts?"],
    ["asks for another unit", "Someone opens the blog. How many seconds do 100 posts take?"],
    ["asks twice", "Someone opens the blog. What do they see? How many queries run for 100 posts?"],
  ])("comes from code when the model %s", async (_, question) => {
    const { words, lesson, checked } = await ask("n-plus-one", "english", { question, explanation });
    expect(words!.question.text).toBe(`Someone opens the blog. ${lesson.question.text}`);
    // The second model reads what the learner will read.
    expect(checked[0].question).toBe(words!.question.text);
  });

  it.each([
    ["a number", "The page shows 100 posts. How many queries run?"],
    ["an amount in words", "Each post takes half a second. How many queries run for 100 posts?"],
    ["no scene", "How many queries run for 100 posts?"],
  ])("is the built-in one alone when the scene has %s", async (_, question) => {
    const { words, lesson } = await ask("n-plus-one", "english", { question, explanation });
    expect(words).toMatchObject({ question: lesson.question, explanation: { text: explanation } });
  });

  it("does not tell the built-in scene twice", async () => {
    const { words, lesson } = await ask("missing-idempotency", "hindi", {
      question: "कोई एक बार payForTicket चलाता है। पहली request Stripe तक पहुँच जाती है, पर जवाब रास्ते में खो जाता है, इसलिए यह code दोबारा try करता है। Stripe कितने charges बना सकता है?",
      explanation: "2 charges बन सकते हैं।",
    });
    expect(words!.question.text).toBe(`कोई एक बार payForTicket चलाता है। ${lesson.question.text}`);
  });

  it("is put together in both scripts for Hinglish", async () => {
    const draft = {
      question: "कोई blog खोलता है। 100 posts पर कितने seconds लगेंगे?", question_roman: "Koi blog kholta hai. 100 posts par kitne seconds lagenge?",
      explanation: "101 queries चलेंगी।", explanation_roman: "101 queries chalengi.",
    };
    const { words, lesson } = await ask("n-plus-one", "hinglish", draft);
    expect(words!.question).toEqual({ text: `Koi blog kholta hai. ${lesson.question.text}`, speech: `कोई blog खोलता है। ${lesson.question.speech}` });
    const wrong = await ask("n-plus-one", "hinglish", { ...draft, question_roman: "Koi blog band karta hai. 100 posts par kitne seconds lagenge?" });
    expect(wrong.words!.question.text).toBe(`Roman: कोई blog खोलता है। ${lesson.question.text}`);
  });

  it("leaves other lessons their own question", async () => {
    const question = "A guest is invited and the mail server is down. What does sendInvite tell its caller?";
    expect((await ask("swallowed-error", "english", { question, explanation: "Nothing at all." })).words!.question.text).toBe(question);
  });

  it("is not labelled as AI's when it is only the built-in one", async () => {
    const t = setup();
    t.model.draft = async () => JSON.stringify({ ...DRAFTS.getRecentOrders, question: "How many queries run for 100 orders?" });
    t.change("orders.ts", orders);
    await t.ready();
    expect(t.state.lesson).toMatchObject({ live: false, question: builtInQuestion(orders, "orders.ts") });
    expect(t.store.words()).toHaveLength(1);
  });
});

describe("Roman text, word by word", () => {
  it.each([
    ["बिल्कुल सही। 101 queries चलेंगी।", "Bilkul sahi. 101 queries chalengi."],
    ["अच्छा guess, पर क्योंकि यह हर order के लिए चलता है, ज़्यादा time लगेगा।", "Accha guess, par kyunki yeh har order ke liye chalta hai, zyada time lagega."],
    ["वह फिर से पहुँच गया, और उन्हें कुछ पता नहीं चला।", "Woh phir se pahunch gaya, aur unhe kuch pata nahi chala."],
    ["तुम्हें बहुत देर इंतज़ार करना पड़ेगा, इसलिए सब एक साथ भेजो।", "Tumhe bahut der intezaar karna padega, isliye sab ek saath bhejo."],
    ["ग्राहक दुकान खोलता है, तो वही पुरानी price दिखाई देती है।", "Grahak dukaan kholta hai, toh wahi purani price dikhai deti hai."],
    ["यह किसके लिए है", "Yeh kis ke liye hai"],
  ])("accepts usual spellings of %s", (speech, roman) => expect(saysTheSame(roman, speech)).toBe(true));

  it.each([
    ["the opposite", "बिल्कुल गलत। 101 queries चलेंगी।", "Bilkul sahi. 101 queries chalengi."],
    ["another verb", "Database error देता है।", "Database error leta hai."],
    ["another order of names", "findMany पहले, findUnique बाद में।", "findUnique pehle, findMany baad mein."],
    ["another case in a name", "getUser चलता है।", "getuser chalta hai."],
    ["an extra word", "यह चलता है।", "Yeh hamesha chalta hai."],
    ["a missing word", "यह हमेशा चलता है।", "Yeh chalta hai."],
    ["less instead of work", "यह कम है।", "Yeh kaam hai."],
  ])("refuses %s", (_, speech, roman) => expect(saysTheSame(roman, speech)).toBe(false));
});

describe("an answer to code that has changed", () => {
  it("is not graded, and the question starts over", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    await t.ready();
    const reply = later<string>();
    t.model.reply = () => reply.promise;
    const sent = t.session.submit("101");
    t.change("orders.ts", twoQueries);
    expect(t.state).toMatchObject({ activity: "idle", lesson: { answered: false, turns: [], question: "How many queries run when this loads 100 orders?" } });
    reply.resolve("Exactly right. 101 queries run.");
    await sent;
    expect(t.state.lesson).toMatchObject({ answered: false, turns: [], picture: undefined });
    expect(t.state.progress).toEqual([]);
    t.model.reply = async () => "Exactly right. 201 queries run.";
    await t.session.submit("201");
    expect(t.state.lesson!.status).toBe("understood");
  });

  it("still counts when only the lines moved or the facts are the same", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    await t.ready();
    const sent = t.session.submit("101");
    t.change("orders.ts", "\n" + orders.replace("rows.push", "rows.unshift"));
    await sent;
    expect(t.state.lesson).toMatchObject({ answered: true, status: "understood" });
  });

  it("starts an answered question over too, and keeps what was learned", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    await t.ready();
    await t.session.submit("101");
    t.change("orders.ts", twoQueries);
    expect(t.state.lesson).toMatchObject({ answered: false, turns: [], picture: undefined, status: "understood" });
    expect(t.asked).toHaveLength(1);
  });
});

describe("what a lesson may cost", () => {
  it("keeps one deadline when unchanged code moves", async () => {
    vi.useFakeTimers();
    const t = setup();
    t.model.draft = () => new Promise(() => {});
    t.change("orders.ts", orders);
    await vi.advanceTimersByTimeAsync(3000);
    t.change("orders.ts", "\n\n" + orders);
    await vi.advanceTimersByTimeAsync(1100);
    expect(t.state.lesson).toMatchObject({ preparing: false, question: builtInQuestion(orders, "orders.ts") });
    expect(t.asked).toHaveLength(1);
  });

  it("does not pay again for a refused draft when the panel is hidden and opened", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    t.change("payments.ts", payments);
    await t.ready();
    t.model.check = async (_, options) => ({ choice: options.includes("given_away") ? "wrong" : options[0]!, confidence: 0.95 });
    await t.session.submit("101");
    await settle();
    const drafts = ["getRecentOrders", "chargeCustomer", "chargeCustomer"];
    expect(t.asked).toEqual(drafts);
    for (let i = 0; i < 3; i++) for (const visible of [false, true]) t.session.configure({ visible });
    await settle();
    t.session.next();
    expect(t.state.lesson).toMatchObject({ preparing: false, question: builtInQuestion(payments, "payments.ts") });
    await settle();
    expect(t.asked).toEqual(drafts);
  });

  it.each(["offline", "busy"] as const)("tries again later, not in a loop, when Sarvam is %s", async (failure) => {
    vi.useFakeTimers();
    const t = setup();
    t.change("orders.ts", orders);
    t.change("payments.ts", payments);
    await vi.advanceTimersByTimeAsync(10);
    const good = t.model.draft;
    t.model.draft = async () => { throw new SarvamError(failure, "no"); };
    await t.session.submit("101");
    await vi.advanceTimersByTimeAsync(10);
    for (let i = 0; i < 5; i++) for (const visible of [false, true]) t.session.configure({ visible });
    await vi.advanceTimersByTimeAsync(10);
    expect(t.asked).toHaveLength(2);
    t.model.draft = good;
    await vi.advanceTimersByTimeAsync(61_000);
    t.session.configure({ visible: true });
    await vi.advanceTimersByTimeAsync(10);
    expect(t.asked).toHaveLength(3);
    t.session.next();
    expect(t.state.lesson!.question).toBe(DRAFTS.chargeCustomer!.question);
  });

  it("is never started by drawing the panel", async () => {
    const t = setup();
    t.change("orders.ts", orders);
    t.change("delivery.ts", delivery);
    await t.ready();
    await t.session.submit("101");
    await vi.waitFor(() => expect(t.store.words()).toHaveLength(2));
    t.store.saveWords([]);
    for (let i = 0; i < 3; i++) t.session.render();
    await settle();
    expect(t.asked).toEqual(["getRecentOrders", "getDeliveryTimes"]);
    expect(t.state.lesson!.question).toBe(ORDERS_QUESTION);
  });
});

describe("a comment in an empty catch", () => {
  const finding = detect(payments, "payments.ts")![0]!;
  const commented = payments.replace("catch (error) {}", "catch (error) {\n    // TODO: handle this\n  }");
  it("is not a fix", () => expect(checkFix(commented, finding)).toBe("still-there"));
  it("does not start a lesson", () => expect(detect(commented, "payments.ts")).toEqual([]));
  it("does not count against a fix when it was there before", () => {
    const fine = "async function f(){ try { await send(a) } catch { /* best effort */ } try { await pay(b) } catch {} }";
    const [found, ...rest] = detect(fine, "a.ts")!;
    expect(rest).toEqual([]);
    expect(found!.id).toBe("swallowed-error|a.ts|f|0");
    expect(checkFix(fine.replace("catch {} }", "catch (e) { throw e } }"), found!)).toBe("fixed");
  });
});
