import { readFileSync } from "node:fs";
import { expect, vi } from "vitest";
import { LiveLessons, type SavedWords, type WordStore } from "../src/app/live-lessons";
import { LiveWriter } from "../src/app/live-writer";
import { Mentor, type Sarvam } from "../src/app/mentor";
import { Session, type Host, type Store } from "../src/app/session";
import type { Progress } from "../src/core/progress";
import { detect, lessonFor } from "../src/core/registry";
import type { SavedLesson } from "../src/core/saved-lesson";
import type { Language, ViewState } from "../src/shared/view";

export const read = (name: string) => readFileSync(new URL(`../examples/chai-store/src/services/${name}`, import.meta.url), "utf8");
export const orders = read("orders.ts");
export const payments = read("payments.ts");
export const delivery = read("delivery.ts");
export const payFixed = payments.replace("catch (error) {}", "catch (error) { throw error }");

export const DRAFTS: Record<string, { question: string; explanation: string }> = {
  getRecentOrders: { question: "Someone opens the shop and getRecentOrders fills the page. How many queries run for 100 orders?", explanation: "101 queries run. findUnique runs again for every order." },
  chargeCustomer: { question: "Say gateway.charge fails. How does whoever called chargeCustomer find out?", explanation: "They never do. The empty catch drops the error." },
  getDeliveryTimes: { question: "A customer waits while getDeliveryTimes fills the map. How many seconds pass for 100 shops?", explanation: "20 seconds. The loop awaits every shop in turn." },
};
export const HINDI = { question: "कोई app में getRecentOrders चलाता है। 100 orders पर कितनी queries चलेंगी?", explanation: "101 queries चलेंगी। findUnique हर order के लिए चलता है।" };

/** What the learner sees for the orders: the model's scene, then the question code grades. */
export const ORDERS_QUESTION = "Someone opens the shop and getRecentOrders fills the page. How many queries run when this loads 100 orders?";
export const HINDI_QUESTION = "कोई app में getRecentOrders चलाता है। 100 orders load करने पर कितनी queries चलेंगी?";

/** Everything a workspace keeps, so a second session can stand in for a reloaded window. */
export function disk() {
  let finished: string[] = [], written: SavedLesson[] = [], words: SavedWords[] = [], progress: Progress = {};
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
  const store: Store & WordStore = {
    topics: () => [], saveTopics: async () => {},
    progress: () => progress, saveProgress: (p) => void (progress = p),
    finished: () => finished, saveFinished: (f) => void (finished = f),
    written: () => written, saveWritten: (w) => void (written = copy(w)),
    words: () => words, saveWords: (w) => void (words = copy(w)),
  };
  return store;
}

export function setup({ store = disk(), key = true, language = "english" as Language, visible = true, trusted = true } = {}) {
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
  const session = new Session(host, new Mentor(connected), store, { language, speakReplies: false, hasKey: key, visible, trusted }, new LiveLessons(new LiveWriter(connected), store));
  const change = (file: string, source: string) => session.fileChanged(file, source, detect(source, file)!);
  const ready = () => vi.waitFor(() => expect(state.lesson && !state.lesson.preparing).toBe(true));
  return { session, store, sarvam, model, asked, shown, change, ready, get state() { return state; } };
}

/** A promise the test settles when it likes. */
export function later<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
export const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

export const builtInQuestion = (source: string, file: string, language: Language = "english") => lessonFor(detect(source, file)![0]!, language).question.text;
