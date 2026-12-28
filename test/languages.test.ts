import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import packageJson from "../package.json";
import { answerQuestion } from "../src/app/topic-teacher";
import { LessonWriter } from "../src/app/lesson-writer";
import type { Sarvam } from "../src/app/mentor";
import { NOTICES, OPENERS, sarvamNotice } from "../src/app/phrases";
import { regionsOf } from "../src/core/agent-turn";
import { EXERCISES } from "../src/core/exercises";
import { CONCEPTS, detect, lessonFor } from "../src/core/registry";
import type { SarvamFailure } from "../src/shared/view";
import { LANGUAGES, STRINGS } from "../src/webview/strings";

const DEVANAGARI = /[\u0904-\u0939]/;

/** Every string inside a table of copy, with the path to it. Functions are called with a sample argument. */
function copyIn(value: unknown, path = ""): [path: string, text: string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") return copyIn(value(2, 2), path);
  return Object.entries(value ?? {}).flatMap(([key, inner]) => copyIn(inner, `${path}.${key}`));
}
const notInHindi = (value: unknown) => copyIn(value).filter(([, text]) => !DEVANAGARI.test(text));

const example = (name: string) => readFileSync(new URL(`../examples/chai-store/src/services/${name}.ts`, import.meta.url), "utf8");
const retry = (key: string) => `import Stripe from "stripe";
const stripe = new Stripe(key);
export async function pay(order) {
  for (let i = 0; i < 2; i++) {
    try {
      return await stripe.paymentIntents.create({ amount: order.total }${key});
    } catch (error) {
      if (i === 1) throw error;
    }
  }
}`;

/** One finding for every way a built-in lesson can be worded. */
const FINDINGS = Object.entries({
  loop: [example("orders")],
  "one query": ["async function f(ids){ for (const id of ids) { await User.findById(id) } }"],
  requests: [example("delivery")],
  sql: [example("customers")],
  "swallowed error": [example("payments")],
  "swallowed error outside a function": ["try { await send(); } catch {}"],
  stock: [example("stock")],
  index: ["const rows = await prisma.order.findMany({ where: { customerId } });", "model Order {\n  id String @id\n  customerId String\n}"],
  "no key": [retry("")],
  "changing key": [retry(", { idempotencyKey: randomUUID() }")],
}).map(([name, [source, schema]]) => ({ name, finding: detect(source!, "a.ts", schema)![0]! }));

it("covers every built-in concept", () => {
  expect(new Set(FINDINGS.map(({ finding }) => finding.conceptId))).toEqual(new Set(CONCEPTS.map((c) => c.id)));
});

describe.each(FINDINGS)("$name", ({ finding }) => {
  // Recorded before Hindi was added.
  it.each(["hinglish", "english"] as const)("still teaches the same lesson in %s", (language) => {
    expect(lessonFor(finding, language)).toMatchSnapshot();
  });

  it("is in Hindi from the question to the fix", () => {
    const { question, explanation, notes, challenge } = lessonFor(finding, "hindi");
    expect(notInHindi({ question, explanation, notes: notes.map((n) => n.text), challenge })).toEqual([]);
    expect(notes.length).toBeGreaterThan(0);
    expect(challenge === undefined).toBe(lessonFor(finding, "english").challenge === undefined);
  });

  it("says the same words aloud in Hindi and Hinglish", () => {
    // A finding outside a function is called "yeh code" in one and "यह code" in the other.
    const spoken = (language: "hindi" | "hinglish") => {
      const { question, explanation } = lessonFor(finding, language);
      return [question.speech, explanation.speech].map((text) => text.replace("yeh", "यह"));
    };
    expect(spoken("hindi")).toEqual(spoken("hinglish"));
  });
});

it("has Hindi for everything in the panel, every notice and every exercise result", () => {
  const failures = Object.keys(STRINGS.hindi.topics.errors) as SarvamFailure[];
  expect(notInHindi([
    STRINGS.hindi,
    OPENERS.hindi,
    NOTICES.hindi,
    failures.map((failure) => sarvamNotice("hindi", failure).text),
    Object.values(EXERCISES).map((exercise) => exercise.messages.hindi),
  ])).toEqual([]);
});

it("keeps the simulated wait as it was in the first two languages", () => {
  expect(STRINGS.hinglish.simulatedWait(10)).toBe("Simulated DB wait, ek baar mein ek query, har query 10 ms.");
  expect(STRINGS.english.simulatedWait(10)).toBe("Simulated DB wait at 10 ms per query, one at a time.");
});

it("offers the same languages in the settings as in the panel", () => {
  const setting = packageJson.contributes.configuration.properties["halo.language"];
  expect(setting.enum).toEqual(Object.keys(LANGUAGES));
  expect(setting.default).toBe("hinglish");
});

describe("text a model writes", () => {
  const sarvam = (reply: string) => {
    const model = vi.fn(async (_: { content: string }[]) => reply);
    const toRoman = vi.fn(async () => "Roman");
    return { model, toRoman, client: { chat: model, write: model, toRoman, choose: async () => ({ choice: "right", confidence: 0.95 }) } as unknown as Sarvam };
  };
  const source = "const price = await redis.get(id);\n";
  const hindi = { title: "Stale cache", file: 1, line: source.trim(), question: "User को क्या दिखेगा?", facts: ["The cache can be stale."], explanation: "पुराना price।", note: "old price" };

  it.each([["hindi", "पुराना price।", 0], ["hinglish", "Roman", 1], ["english", "The old price.", 0]] as const)("is shown in the right script in %s", async (language, shown, times) => {
    const draft = { ...hindi, explanation: language === "english" ? shown : hindi.explanation };
    const topic = sarvam(draft.explanation);
    const asked = { explanation: "", recent: [], question: "Why?" };
    expect((await answerQuestion(topic.client, language, { topic: "Redis" }, asked)).text).toBe(shown);
    expect(topic.toRoman).toHaveBeenCalledTimes(times);

    const lesson = sarvam(JSON.stringify(draft));
    const change = { file: "a.ts", source, regions: regionsOf(source, [source]) };
    const finding = await new LessonWriter(() => lesson.client).write({ message: "", changes: [change] }, language, []);
    expect(finding!.written!.explanation).toEqual({ text: shown, speech: draft.explanation });

    const inDevanagari = ({ model }: typeof topic) => model.mock.calls[0]![0][0]!.content.includes("Write it in Devanagari, never in Roman letters");
    // The thinking model takes "Hinglish" to mean Roman letters, which cannot be spoken, so topics are asked for in Hindi.
    expect(inDevanagari(topic)).toBe(language !== "english");
    expect(inDevanagari(lesson)).toBe(language === "hindi");
  });
});
