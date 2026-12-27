/**
 * Live, paid check of the lessons and replies a model writes, on Halo's own examples only.
 * Every request is counted in a file, so the cap holds across runs. Read each accepted text against its code.
 * `replay` costs nothing: it runs today's rules over every saved lesson draft, from other logs too when they are named.
 *
 *   npm run build && node --env-file=.env dist/live-check.js lessons n-plus-one:hindi:chai swallowed-error:english:sample
 *   npm run build && node --env-file=.env dist/live-check.js replies 0 1 2
 *   npm run build && node dist/live-check.js replay out/live-teaching.jsonl
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { LiveWriter, readDraft } from "../src/app/live-writer";
import { Mentor } from "../src/app/mentor";
import type { Finding } from "../src/core/concept";
import { sampleFinding } from "../src/core/recall-samples";
import { detect, lessonFor } from "../src/core/registry";
import { saysTheSame } from "../src/core/roman";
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

async function replay(logs: string[]) {
  for (const line of (logs.length > 0 ? logs : [LOG]).flatMap((log) => readFileSync(log, "utf8").trim().split("\n"))) {
    const { id, language, file, step, result } = JSON.parse(line);
    if (!["chat", "write"].includes(step) || !file || typeof result !== "string") continue;
    const finding = file === "recall.js" ? sampleFinding(id) : example(id)!;
    const { draft, flaw } = readDraft(result, finding, language);
    console.log(`\n${id} ${language} ${file}: ${flaw ?? "passes"}`);
    if (!draft) continue;
    console.log(`  ${draft.question}\n  ${draft.explanation}`);
    if (language !== "hinglish") continue;
    const same = (speech: string, roman?: string) => (speech === "" ? "nothing to spell" : roman && saysTheSame(roman, speech) ? roman : "Transliterate");
    console.log(`  Roman scene or question: ${same(draft.scene ?? draft.question, draft.questionRoman)}\n  Roman explanation: ${same(draft.explanation, draft.explanationRoman)}`);
  }
}

const [mode, ...cases] = process.argv.slice(2);
const MODES: Record<string, (cases: string[]) => Promise<void>> = { lessons, replies, replay };
void MODES[mode!]!(cases).then(() => console.log(`\n${spent()} of ${CAP} requests used`));
