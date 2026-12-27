/**
 * Live, paid check of the lessons, replies and hints a model writes, on Halo's own examples only.
 * Every request is counted in a file, so the cap holds across runs. Read each accepted text against its code.
 * `replay` costs nothing: it runs today's rules over every saved lesson draft.
 *
 *   npm run build && node --env-file=.env dist/live-check.js lessons n-plus-one:hindi:chai swallowed-error:english:sample
 *   npm run build && node --env-file=.env dist/live-check.js replies 0 1 2
 *   npm run build && node --env-file=.env dist/live-check.js hints 0 1 2
 *   npm run build && node dist/live-check.js replay
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { FixFeedback, type Outcome } from "../src/app/fix-feedback";
import { LiveWriter, parse } from "../src/app/live-writer";
import { Mentor } from "../src/app/mentor";
import type { Finding } from "../src/core/concept";
import { EXERCISES, type ExerciseId } from "../src/core/exercises";
import { flawIn } from "../src/core/live";
import { sampleFinding } from "../src/core/recall-samples";
import { checkFix, conceptById, detect, lessonFor } from "../src/core/registry";
import { saysTheSame } from "../src/core/roman";
import { verifyExercise } from "../src/extension/simulator";
import { SarvamClient } from "../src/sarvam/client";
import type { Language } from "../src/shared/view";

const LEDGER = "out/live-teaching-requests.txt";
const LOG = "out/live-teaching.jsonl";
const CAP = Math.min(40, Number(process.env.CALL_LIMIT ?? 40));

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey && process.argv[2] !== "replay") throw new Error("Set SARVAM_API_KEY first.");
const spent = () => { try { return Number(readFileSync(LEDGER, "utf8")); } catch { return 0; } };

/** A client that counts, times and logs. */
function counted(note: object): SarvamClient {
  const client = new SarvamClient({ apiKey: apiKey!, fetch: async (url, init) => {
    const used = spent();
    if (used >= CAP) throw new Error(`Request cap of ${CAP} reached`);
    writeFileSync(LEDGER, String(used + 1));
    return fetch(url, init);
  } });
  // UNCHECKED=1 stops after one draft, to try out instructions for half the price.
  if (process.env.UNCHECKED) client.choose = async () => { throw new Error("not checked"); };
  const timed = <K extends "write" | "chat" | "choose" | "toRoman" | "speak">(name: K) => {
    const run = client[name].bind(client) as (...args: unknown[]) => Promise<unknown>;
    (client as any)[name] = async (...args: unknown[]) => {
      const start = performance.now();
      const result = await run(...args).catch((error: Error) => ({ error: error.message }));
      const ms = Math.round(performance.now() - start);
      const shown = name === "speak" ? "audio" : result;
      appendFileSync(LOG, JSON.stringify({ ...note, step: name, ms, result: shown }) + "\n");
      console.log(`    ${Object.values(note).join(" ")}: ${name} ${ms} ms`, name === "toRoman" || name === "speak" ? "" : JSON.stringify(shown));
      if (result && typeof result === "object" && "error" in result) throw new Error(String(result.error));
      return result;
    };
  };
  (["write", "chat", "choose", "toRoman", "speak"] as const).forEach(timed);
  return client;
}

const example = (id: string): Finding | undefined => {
  for (const file of ["orders", "customers", "payments", "delivery", "stock"]) {
    const source = readFileSync(`examples/chai-store/src/services/${file}.ts`, "utf8");
    const found = detect(source, `${file}.ts`)!.find((finding) => finding.conceptId === id);
    if (found) return found;
  }
  return undefined;
};

/** Wrong, half right and lost, once each. The verdict is graded live unless code can settle it. */
const ANSWERS: [string, Language, string][] = [
  ["n-plus-one", "hinglish", "bas ek query chalegi"],
  ["swallowed-error", "hindi", "उसे error मिल जाएगा"],
  ["race-condition", "english", "The database rejects the second one"],
  ["sequential-requests", "hinglish", "sab ek saath chalengi, toh 200 ms"],
  ["sql-injection", "hindi", "email query में जुड़ जाता है"],
  ["missing-idempotency", "english", "I don't know"],
  ["n-plus-one", "english", "100"],
  ["swallowed-error", "hinglish", "pata nahi chalega"],
];

/** A few at a time, so a run stays short without tripping the rate limit. */
async function inParallel<T>(items: T[], run: (item: T) => Promise<void>) {
  const queue = items.values();
  await Promise.all(Array.from({ length: 4 }, async () => { for (const item of queue) await run(item); }));
}

/** Each case is concept:language:source, where the source is Halo's Chai Store or its recall sample. */
async function lessons(cases: string[]) {
  await inParallel(cases, async (name) => {
    const [id, language, source] = name.split(":") as [string, Language, string];
    const finding = source === "chai" ? example(id)! : sampleFinding(id);
    const start = performance.now();
    const words = await new LiveWriter(() => counted({ id, language, file: finding.file })).write(finding, language).catch((error: Error) => error.message);
    const ms = Math.round(performance.now() - start);
    appendFileSync(LOG, JSON.stringify({ id, language, file: finding.file, step: "lesson", ms, result: words ?? null }) + "\n");
    console.log(`${id} ${language} ${finding.file} => ${ms} ms`, words ?? "REJECTED");
  });
}

async function replies(numbers: string[]) {
  await inParallel(numbers.map((n) => ANSWERS[Number(n)]!), async ([id, language, learner]) => {
    const finding = example(id) ?? sampleFinding(id);
    const client = counted({ id, language, learner });
    const mentor = new Mentor(() => client);
    const start = performance.now();
    let audio: Promise<unknown> | undefined;
    const reply = await mentor.answer({ finding, language, lesson: lessonFor(finding, language) }, learner, (speech) => {
      if (!process.env.SILENT) audio = mentor.speak(speech, language);
    });
    const shown = Math.round(performance.now() - start);
    // SILENT=1 leaves out Bulbul, to save requests once its time is known.
    if (!process.env.SILENT) await (audio ?? mentor.speak(reply.line.speech, language));
    const heard = Math.round(performance.now() - start);
    appendFileSync(LOG, JSON.stringify({ id, language, learner, step: "reply", shown, heard, result: reply }) + "\n");
    console.log(`${id} ${language} "${learner}" => text ${shown} ms, audio ${heard} ms, ${reply.verdict}, built-in: ${reply.isBuiltIn}\n     ${reply.line.text}`);
  });
}

/** Edits a learner might save that do not solve it: concept, language, file, what they changed, and the simulator to run. */
const EDITS: [string, Language, string, [string | RegExp, string], ExerciseId?][] = [
  ["n-plus-one", "english", "orders", [/for \(const order of orders\) \{([\s\S]*?)\n  \}/, "await Promise.all(orders.map(async (order) => {$1\n  }));"], "orders"],
  ["swallowed-error", "hindi", "payments", ["catch (error) {}", "catch {}"]],
  ["n-plus-one", "hinglish", "orders", [/    const customer = await[\s\S]*?\}\);\n    rows.push\(.*\n/, "    rows.push({ ...order, customer: order.customerId });\n"], "orders"],
  ["race-condition", "english", "stock", [/await db.product.update\(.*\n/, "await db.product.updateMany({ where: { id }, data: { stock: { decrement: 1 } } });\n"], "stock"],
  ["sequential-requests", "hinglish", "delivery", ["for (const shop of shops) {", "for (let i = 0; i < shops.length; i++) {\n    const shop = shops[i];"]],
  ["sql-injection", "hindi", "customers", ["'${email}'", "'${email.trim()}'"]],
  ["race-condition", "hinglish", "stock", ["product.stock <= 0", "product.stock < 1"], "stock"],
];

/** DRY=1 only says what Halo's own check finds. */
async function hints(numbers: string[]) {
  await inParallel(numbers.map((n) => EDITS[Number(n)]!), async ([id, language, file, [from, to], exercise]) => {
    const finding = example(id)!;
    const source = readFileSync(`examples/chai-store/src/services/${file}.ts`, "utf8").replace(from, to);
    const checked = checkFix(source, finding);
    const outcome: Outcome = exercise && (checked === "fixed" || checked === "removed") ? await verifyExercise(exercise, source) : checked;
    const { challenge } = lessonFor(finding, language);
    const message =
      outcome === "still-there" ? challenge!.stillThere
      : outcome === "removed" ? challenge!.removed
      : exercise && (outcome === "incorrect" || outcome === "unsupported") ? EXERCISES[exercise].messages[language][outcome]
      : "";
    console.log(`${id} ${language}: ${outcome}, built-in: ${message}`);
    if (process.env.DRY) return;
    const start = performance.now();
    const hint = await new FixFeedback(() => counted({ id, language, outcome })).on({ finding, source, outcome, message, language }, () => true);
    const ms = Math.round(performance.now() - start);
    appendFileSync(LOG, JSON.stringify({ id, language, outcome, step: "hint", ms, result: hint ?? null }) + "\n");
    console.log(`${id} ${language} ${outcome} => ${ms} ms`, hint ?? "REJECTED");
  });
}

/** Lessons only: a hint is judged against an edit, which the log does not keep. */
async function replay() {
  for (const line of readFileSync(LOG, "utf8").trim().split("\n")) {
    const { id, language, file, step, result } = JSON.parse(line);
    if (step !== "chat" || !file || typeof result !== "string") continue;
    const finding = file === "recall.js" ? sampleFinding(id) : example(id)!;
    const draft = parse(result);
    const flaw = draft ? flawIn(draft, lessonFor(finding, language), finding, conceptById(id), language) : "unreadable";
    const same = (speech = "", roman = "") => saysTheSame(roman, speech);
    const roman = language === "hinglish" ? `, Roman matches: ${same(draft?.question, draft?.questionRoman)} ${same(draft?.explanation, draft?.explanationRoman)}` : "";
    console.log(`${id} ${language} ${file}: ${flaw ?? "passes"}${roman}\n  `, draft);
  }
}

const [mode, ...cases] = process.argv.slice(2);
const MODES: Record<string, (cases: string[]) => Promise<void>> = { lessons, replies, hints, replay };
void MODES[mode!]!(cases).then(() => console.log(`\n${spent()} of ${CAP} requests used`));
