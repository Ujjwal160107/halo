import { CONCEPT_STEPS, type Language, type Quiz, type ViewState } from "../shared/view";
import type { Progress } from "./progress";
import { dueAt, dueRecall, nextStep, validStep } from "./recall";

export interface LearnedTopic {
  title: string;
  language: Language;
  quiz: Quiz;
  status: "met" | "understood";
  /** When this status was reached. */
  at: string;
  recall: { at: string; step: number };
}

const LIMIT = 100;
const key = (title: string) => title.trim().toLowerCase();
export const sameTopic = (a: string, b: string) => key(a) === key(b);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
// Translation and Roman spelling can expand the original English quiz.
const text = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 2000 && !!value.trim();
const timestamp = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

export function readLocalizedQuiz(value: unknown): Quiz | undefined {
  if (!object(value)) return;
  const { question, reason, options, correct } = value;
  if (!text(question) || !text(reason) || !Array.isArray(options) || options.length < 2 || options.length > 3) return;
  const choices = [...options];
  if (!choices.every(text) || new Set(choices.map(key)).size !== choices.length) return;
  if (typeof correct !== "number" || !Number.isInteger(correct) || correct < 0 || correct >= choices.length) return;
  return { question, reason, options: choices, correct };
}

function readTopic(value: unknown): LearnedTopic | undefined {
  if (!object(value)) return;
  const { title, language, status, at, recall } = value;
  if (!text(title) || (language !== "english" && language !== "hindi" && language !== "hinglish")) return;
  if ((status !== "met" && status !== "understood") || !timestamp(at)) return;
  if (!object(recall) || !timestamp(recall.at) || !validStep(recall.step)) return;
  const quiz = readLocalizedQuiz(value.quiz);
  if (quiz) return { title: title.trim(), language, quiz, status, at, recall: { at: recall.at, step: recall.step } };
}

/** Keep only the latest answer per topic. Never carry unrelated fields from storage into a new save. */
export function readTopics(value: unknown): LearnedTopic[] {
  if (!Array.isArray(value)) return [];
  const valid = value.map(readTopic).filter((topic): topic is LearnedTopic => !!topic);
  valid.sort((a, b) => Date.parse(b.recall.at) - Date.parse(a.recall.at));
  const topics = new Map<string, LearnedTopic>();
  for (const topic of valid) {
    const id = key(topic.title);
    if (!topics.has(id)) topics.set(id, topic);
    if (topics.size === LIMIT) break;
  }
  return [...topics.values()];
}

export function recordPick(
  topics: LearnedTopic[], title: string, language: Language, quiz: Quiz, correct: boolean, recall: boolean, now: Date,
): LearnedTopic[] {
  const previous = topics.find((topic) => sameTopic(topic.title, title));
  const status = correct || previous?.status === "understood" ? "understood" : "met";
  const at = now.toISOString();
  const step = nextStep(recall && previous ? previous.recall.step : 0, correct ? "correct" : "incorrect");
  return readTopics([{
    title, language, quiz, status, at: previous?.status === status ? previous.at : at, recall: { at, step },
  }, ...topics]);
}

/** A chat can name a built-in concept. Show the furthest step reached in either place. */
export function progressList(progress: Progress, topics: LearnedTopic[]): ViewState["progress"] {
  const rows = new Map<string, ViewState["progress"][number]>();
  for (const { title, status } of [...Object.values(progress), ...topics]) {
    const id = key(title);
    const row = rows.get(id);
    if (!row) rows.set(id, { title, status });
    else if (CONCEPT_STEPS.indexOf(status) > CONCEPT_STEPS.indexOf(row.status)) row.status = status;
  }
  return [...rows.values()];
}

export function nextRecall(
  progress: Progress, topics: LearnedTopic[], now: Date,
): { kind: "code"; id: string } | { kind: "topic"; topic: LearnedTopic } | undefined {
  const id = dueRecall(progress, now);
  let earliest = id ? dueAt(progress[id]!) : Infinity;
  let selected: LearnedTopic | undefined;
  for (const topic of topics) {
    const due = dueAt(topic);
    if (due <= now.getTime() && due < earliest) {
      earliest = due;
      selected = topic;
    }
  }
  if (selected) return { kind: "topic", topic: selected };
  if (id) return { kind: "code", id };
}
