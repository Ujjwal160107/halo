import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FixFeedback } from "../src/app/fix-feedback";
import { Mentor, type Sarvam } from "../src/app/mentor";
import { Session, type Host, type Store } from "../src/app/session";
import type { Finding } from "../src/core/concept";
import { exerciseFor, type Simulation } from "../src/core/exercises";
import { editOf, flawInHint } from "../src/core/hint";
import type { Progress } from "../src/core/progress";
import { detect, lessonFor } from "../src/core/registry";
import type { Language, ViewState } from "../src/shared/view";
import { savedLessons } from "./saved-lessons";

const read = (name: string) => readFileSync(new URL(`../examples/chai-store/src/services/${name}`, import.meta.url), "utf8");
const orders = read("orders.ts");
const parallel = orders.replace(/for \(const order of orders\) \{([\s\S]*?)\n  \}/, "await Promise.all(orders.map(async (order) => {$1\n  }));");
const dropped = orders.replace(/ {2}for \([\s\S]*? {2}}\n/, "  rows.push(...orders);\n");
const joined = orders.replace(/ {2}for \([\s\S]*? {2}}\n/, "  await db.customer.findMany({ where: {} });\n");
const HINT = "You moved the query into Promise.all, but it still runs for every order. What do all those calls have in common?";

afterEach(() => vi.useRealTimers());

function setup({ language = "english" as Language, key = true, visible = true } = {}) {
  let state!: ViewState;
  let progress: Progress = {};
  const model = {
    hint: async (): Promise<string> => JSON.stringify({ hint: HINT }),
    check: async () => ({ choice: "sound", confidence: 0.95 }),
  };
  const sarvam = {
    chat: vi.fn(async (_: { content: string }[]) => model.hint()),
    choose: vi.fn(async () => model.check()),
    toRoman: vi.fn(async (text: string) => `Roman: ${text}`),
  };
  const runs: ((result: Simulation) => void)[] = [];
  const host: Host = {
    render: (s) => void (state = structuredClone(s)),
    level: () => {}, play: () => {}, silence: () => {}, highlight: () => {},
    openSandbox: async () => {}, record: async () => { throw new Error("not used"); },
  };
  const store: Store = {
    progress: () => progress, saveProgress: (p) => void (progress = p),
    finished: () => [], saveFinished: () => {}, written: () => [], saveWritten: () => {},
  };
  const feedback = new FixFeedback(() => (key ? (sarvam as unknown as Sarvam) : undefined));
  const session = new Session(host, new Mentor(() => undefined), store, { language, speakReplies: false, hasKey: key, visible }, savedLessons, feedback);
  const open = async (file: string, source: string, answer: string) => {
    session.fileChanged(file, source, detect(source, file)!);
    await session.submit(answer);
  };
  const save = (source: string) => session.sandboxSaved(state.lesson!.id, source);
  return {
    session, host, model, sarvam, runs, open, save,
    simulate: () => void (host.verifyPractice = (finding) => {
      const exercise = exerciseFor(finding, (name) => name);
      return exercise && { exercise, result: new Promise((resolve) => runs.push(resolve)) };
    }),
    get state() { return state; },
    get challenge() { return state.lesson!.challenge!; },
  };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const builtIn = (which: "stillThere" | "removed", language: Language = "english") => lessonFor(detect(orders, "orders.ts")![0]!, language).challenge![which];

describe("a hint about a saved fix", () => {
  it("replaces the built-in message, which is shown at once", async () => {
    const t = setup();
    await t.open("orders.ts", orders, "101");
    t.save(parallel);
    expect(t.challenge).toMatchObject({ status: "still-there", message: builtIn("stillThere"), live: false });
    await vi.waitFor(() => expect(t.challenge).toMatchObject({ status: "still-there", message: HINT, live: true }));
  });

  it("is given for a fix that lost its job, and for a failed run, once each", async () => {
    const t = setup();
    t.model.hint = async () => JSON.stringify({ hint: "You took the customer lookup out. Where would each name come from now?" });
    await t.open("orders.ts", orders, "101");
    t.save(dropped);
    await vi.waitFor(() => expect(t.challenge).toMatchObject({ status: "removed", live: true }));
    t.simulate();
    t.save(joined);
    await settle();
    // The run has not finished, so there is no result to talk about.
    expect(t.sarvam.chat).toHaveBeenCalledTimes(1);
    t.runs[0]!("incorrect");
    await vi.waitFor(() => expect(t.challenge).toMatchObject({ status: "open", live: true }));
    expect(t.sarvam.chat).toHaveBeenCalledTimes(2);
  });

  it("is never written for unfinished, fixed or unchanged code, without a key, or behind a closed panel", async () => {
    const t = setup();
    await t.open("orders.ts", orders, "101");
    for (const source of ["function (", orders, orders.replaceAll("  ", "    "), joined]) t.save(source);
    expect(t.challenge.status).toBe("fixed");
    await settle();
    expect(t.sarvam.chat).not.toHaveBeenCalled();
    for (const options of [{ key: false }, { visible: false }]) {
      const other = setup(options);
      await other.open("orders.ts", orders, "101");
      other.save(parallel);
      await settle();
      expect(other.challenge.message).toBe(builtIn("stillThere"));
      expect(other.sarvam.chat).not.toHaveBeenCalled();
    }
  });

  it("sends only the function, without its secrets", async () => {
    const t = setup();
    await t.open("orders.ts", orders, "101");
    t.save("const elsewhere = 1;\n" + parallel.replace("const rows", 'const apiKey = "very-secret-value";\n  const rows'));
    await vi.waitFor(() => expect(t.sarvam.choose).toHaveBeenCalled());
    const sent = JSON.stringify([t.sarvam.chat.mock.calls, t.sarvam.choose.mock.calls]);
    expect(sent).toContain("Promise.all");
    expect(sent).not.toMatch(/elsewhere|very-secret-value|usual fix/);
  });

  it("is dropped when a newer save, a real fix or the next lesson comes first", async () => {
    for (const move of [
      (t: ReturnType<typeof setup>) => t.save(joined),
      (t: ReturnType<typeof setup>) => t.session.fileChanged("orders.ts", joined, []),
      (t: ReturnType<typeof setup>) => t.session.next(),
    ]) {
      const t = setup();
      let answer!: (hint: string) => void;
      t.model.hint = () => new Promise((resolve) => (answer = resolve));
      await t.open("orders.ts", orders, "101");
      t.save(parallel);
      move(t);
      answer(JSON.stringify({ hint: HINT }));
      await settle();
      expect(JSON.stringify(t.state)).not.toContain(HINT);
      // Nobody was waiting, so the check was not paid for.
      expect(t.sarvam.choose).not.toHaveBeenCalled();
    }
  });

  it("is paid for once when the same code is saved again", async () => {
    const t = setup();
    await t.open("orders.ts", orders, "101");
    t.save(parallel);
    t.save(parallel);
    await vi.waitFor(() => expect(t.challenge.message).toBe(HINT));
    t.save(parallel);
    await vi.waitFor(() => expect(t.challenge.message).toBe(HINT));
    expect(t.sarvam.chat).toHaveBeenCalledOnce();
  });

  it("does not arrive late", async () => {
    vi.useFakeTimers();
    const t = setup();
    let answer!: (hint: string) => void;
    t.model.hint = () => new Promise((resolve) => (answer = resolve));
    await t.open("orders.ts", orders, "101");
    t.save(parallel);
    await vi.advanceTimersByTimeAsync(3100);
    answer(JSON.stringify({ hint: HINT }));
    await vi.advanceTimersByTimeAsync(100);
    expect(t.challenge.message).toBe(builtIn("stillThere"));
  });

  it.each([
    ["claims success", (t: ReturnType<typeof setup>) => void (t.model.hint = async () => JSON.stringify({ hint: "Well done, the problem is fixed." }))],
    ["is refused by the check", (t: ReturnType<typeof setup>) => void (t.model.check = async () => ({ choice: "contradicts", confidence: 0.9 }))],
    ["is unsure", (t: ReturnType<typeof setup>) => void (t.model.check = async () => ({ choice: "sound", confidence: 0.5 }))],
    ["fails", (t: ReturnType<typeof setup>) => void (t.model.hint = async () => { throw new Error("no"); })],
  ])("leaves the built-in message when it %s", async (_, prepare) => {
    const t = setup();
    prepare(t);
    await t.open("orders.ts", orders, "101");
    t.save(parallel);
    await settle();
    expect(t.challenge).toMatchObject({ status: "still-there", message: builtIn("stillThere"), live: false });
  });

  it("is read in Roman letters in Hinglish, and hidden in another language", async () => {
    const t = setup({ language: "hinglish" });
    const hint = "तुमने query को Promise.all में रखा, पर वह हर order के लिए चलती है।";
    const hint_roman = "Tumne query ko Promise.all mein rakha, par vah har order ke liye chalti hai.";
    t.model.hint = async () => JSON.stringify({ hint, hint_roman });
    await t.open("orders.ts", orders, "101");
    t.save(parallel);
    await vi.waitFor(() => expect(t.challenge.message).toBe(hint_roman));
    t.session.configure({ language: "english" });
    expect(t.challenge).toMatchObject({ message: builtIn("stillThere"), live: false });
  });
});

describe("the rules for a hint", () => {
  const finding: Finding = detect(orders, "orders.ts")![0]!;
  const edit = editOf(finding, parallel)!;
  const flaw = (hint: string, language: Language = "english") => flawInHint(hint, edit, [builtIn("stillThere")], ["For 100 orders that is 101 queries."], language);

  it("let good ones through", () => {
    expect(flaw(HINT)).toBeUndefined();
    expect(flaw("`take: limit` is the same as before. What runs for every order?")).toBeUndefined();
    expect(flaw("Query अभी भी हर order के लिए चलती है। Loop के अंदर क्या बचा है?", "hindi")).toBeUndefined();
  });
  it.each([
    ["against the result", "The query is now fixed."],
    ["against the result", "That works now. Look at the loop."],
    ["the solution", "Write `const ids = orders.map((o) => o.id)` first."],
    ["the solution", "Try groupBy.customerId on the list."],
    ["too long", "You moved it. It still runs for each order. Look again."],
    ["a number from nowhere", "It still runs 500 queries."],
    ["a line number", "Look at line 9 again."],
    ["the wrong language", "Query अभी भी चलती है।"],
  ])("refuse %s", (reason, hint) => expect(flaw(hint)).toBe(reason));
  it("refuse praise in Hindi", () => {
    expect(flaw("बढ़िया, problem solve हो गया।", "hindi")).toBe("against the result");
    expect(flaw("आपने query हटा दी।", "hindi")).toBe("the wrong language");
  });
  it("compare one named function, and only when it changed", () => {
    expect(editOf(finding, orders.replaceAll("  ", "\t"))).toBeUndefined();
    expect(editOf(finding, orders.replace("getRecentOrders", "somethingElse"))).toBeUndefined();
    expect(edit.after).toContain("Promise.all");
    expect(edit.after).not.toContain("import ");
  });
});
