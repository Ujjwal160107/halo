/**
 * Live, paid check of chat lessons: how long they are, whether they pass their checks, and what they say.
 * All chats are made up. Every request is counted in a file, so CALL_LIMIT holds across runs. Read each text: code cannot judge the teaching.
 *
 *   npm run build && CALL_LIMIT=20 node --env-file=.env dist/topic-check.js english sampling debouncing
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { answerQuestion, teachTopic, topicQuiz } from "../src/app/topic-teacher";
import { SarvamClient } from "../src/sarvam/client";
import type { Language } from "../src/shared/view";

const LEDGER = "out/topic-check-requests.txt";
const LOG = "out/topic-check.jsonl";
const CAP = Number(process.env.CALL_LIMIT ?? 0);
mkdirSync("out", { recursive: true });

const CASES: Record<string, { topic: string; conversation?: string; questions: string[] }> = {
  sampling: {
    topic: "statistical sampling",
    conversation: "Learner: Explain the principle.\nAgent: You don't need to read every row to get a useful answer. Say a table has 1,000,000 rows and you count orders from France. We read a random 1%, about 10,000 rows, and find 2,000 French orders. Each sampled row stands for 100 real ones, so the estimate is 200,000. The margin of error at 95% confidence is about 8,700, or 4.4%. Error shrinks with the square root of the sample size, so halving it takes four times as many rows.",
    questions: ["how much error margin?", "can I use this for billing?"],
  },
  debouncing: {
    topic: "Debouncing",
    conversation: "Learner: Each keystroke in search triggers another lookup.\nAgent: Reset a timer on each keystroke and only search after 300 ms of silence.",
    questions: ["What if I type slowly?"],
  },
  caching: {
    topic: "Caching",
    conversation: "Learner: The menu is read frequently. Can we avoid reading it from the database each time?\nAgent: We could cache the menu in Redis for ten minutes and invalidate it after edits.",
    questions: ["What happens after ten minutes?"],
  },
  payout: {
    topic: "Idempotency",
    conversation: "Learner: Two clicks on Claim both paid out coins. How do we prevent that?\nAgent: Store a unique request ID with the payout in one transaction. When a duplicate arrives, return the previous result without paying again.",
    questions: ["What if the first request times out?"],
  },
  locking: {
    topic: "optimistic concurrency control",
    conversation: "Learner: Priya changed a price, then Rahul saved an old form and her price was gone.\nAgent: The form sends back the version it loaded. The update now only applies when the version still matches.",
    questions: ["so do we lock the row?"],
  },
  keyword: { topic: "Rate limiting", questions: ["why not just add more servers?"] },
};

const spent = () => { try { return Number(readFileSync(LEDGER, "utf8")); } catch { return 0; } };
const log = (entry: object) => appendFileSync(LOG, JSON.stringify(entry) + "\n");

const client = new SarvamClient({ apiKey: process.env.SARVAM_API_KEY!, fetch: async (url, init) => {
  if (spent() >= CAP) throw new Error(`Request cap of ${CAP} reached`);
  writeFileSync(LEDGER, String(spent() + 1));
  const response = await fetch(url, init);
  const body: any = await response.clone().json().catch(() => undefined);
  log({ url: String(url), status: response.status, out: body?.choices?.[0]?.message?.content ?? body?.answers ?? body?.transliterated_text });
  return response;
} });

async function show(name: string, make: () => Promise<string>) {
  const start = performance.now();
  const text = await make().catch((error: Error) => `FAILED: ${error.message}`);
  const entry = { name, ms: Math.round(performance.now() - start), words: text.split(/\s+/).length, text };
  log(entry);
  console.log(`\n${name}: ${entry.words} words, ${entry.ms} ms\n${text}`);
}

async function run(language: Language, name: string) {
  const { questions, ...subject } = CASES[name]!;
  let lesson: Awaited<ReturnType<typeof teachTopic>> | undefined;
  await show(`${name} lesson`, async () => (lesson = await teachTopic(client, language, subject)).line.text);
  if (!lesson) return;
  const { explanation, quiz } = lesson;
  await Promise.all([
    ...questions.map((question) => show(`${name} "${question}"`, async () =>
      (await answerQuestion(client, language, subject, { explanation, recent: [], question })).line.text)),
    show(`${name} quiz`, async () => {
      const { question, options, correct, reason } = await topicQuiz(client, language, subject.topic, explanation, quiz);
      return [question, ...options.map((option, i) => `${i === correct ? "*" : "-"} ${option}`), reason].join("\n");
    }),
  ]);
}

const [language, ...names] = process.argv.slice(2);
void Promise.all((names.length ? names : Object.keys(CASES)).map((name) => run(language as Language, name)))
  .then(() => console.log(`\n${spent()} of ${CAP} requests used`));
