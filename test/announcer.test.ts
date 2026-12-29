import { describe, expect, it } from "vitest";
import type { LessonView, TopicStage, TopicStudyView, ViewState } from "../src/shared/view";
import { newsIn } from "../src/webview/announcer";
import { answered, ready } from "./webview/fixtures";

const base: ViewState = { language: "english", hasKey: true, speakReplies: true, agent: "ready", activity: "idle", progress: [], waiting: 0, chat: ready };
const inLesson = (change: Partial<LessonView> = {}): ViewState => ({ ...base, lesson: { ...answered, ...change } });
const asking: ViewState = { ...base, chat: { ...ready, topic: "Redis" } };
const explained: ViewState = { ...base, chat: { ...ready, topic: "Redis", answer: "It keeps data in memory." } };
const studying = (study: TopicStudyView): ViewState => ({ ...base, chat: { ...ready, topic: "Redis", answer: "It keeps data in memory.", study } });
const studyOf = ({ chat }: ViewState) => (chat as { study: TopicStudyView }).study;

describe("what a screen reader is told", () => {
  it("is nothing for a redraw or a new language", () => {
    for (const state of [explained, inLesson()]) {
      expect(newsIn(state, { ...state })).toBe("");
      expect(newsIn(state, { ...state, language: "hindi" })).toBe("");
    }
  });

  it("follows a topic from the request to the answer or the error", () => {
    expect(newsIn(base, asking)).toContain("Redis");
    expect(newsIn(asking, explained)).toMatch(/^It keeps data in memory\./);
    expect(newsIn(asking, { ...base, chat: { ...ready, topic: "Redis", error: "offline" } })).not.toBe("");
  });

  it("does not read out the steps on the way", () => {
    const at = (stage: TopicStage): ViewState => ({ ...base, chat: { ...ready, topic: "Redis", stage } });
    expect(newsIn(base, at("reading"))).toContain("Redis");
    expect(newsIn(asking, at("reading"))).toBe("");
    expect(newsIn(at("checking"), at("rewriting"))).toBe("");
    expect(newsIn(at("translating"), explained)).toMatch(/^It keeps data in memory\./);
  });

  it("covers questions and the quiz on a topic, once each", () => {
    const quiet = studying({ replies: [] });
    const waiting = studying({ replies: [], pending: "question" });
    const replied = studying({ replies: [{ question: "Why?", answer: "Memory is fast." }] });
    const quiz = { quizId: "expiry", question: "What if it expires?", options: ["Fetch it", "Nothing"], correct: 0, reason: "It is gone." };
    expect(newsIn(quiet, waiting)).toBe("Thinking…");
    expect(newsIn(waiting, replied)).toBe("Memory is fast.");
    expect(newsIn(replied, studying({ ...studyOf(replied), loadingVoice: 0 }))).toBe("");
    expect(newsIn(quiet, studying({ replies: [], quiz }))).toBe("What if it expires?");
    const failed = studying({ replies: [], problem: { kind: "question", reason: "busy" } });
    expect(newsIn(waiting, failed)).toContain("busy");
    expect(newsIn(failed, { ...failed })).toBe("");
  });

  it("announces a new playback failure once, even if the question was rejected too", () => {
    const question = studying({ replies: [], problem: { kind: "question", reason: "rejected" } });
    const voice = studying({ replies: [], problem: { kind: "voice", reason: "rejected" } });
    expect(newsIn(explained, question)).toContain("could not verify");
    expect(newsIn(question, voice)).toContain("Playback failed");
    expect(newsIn(voice, structuredClone(voice))).toBe("");
    expect(newsIn(voice, { ...voice, language: "hindi" })).toBe("");
    const retry = studying({ replies: [], loadingVoice: 0 });
    expect(newsIn(voice, retry)).toBe("");
    expect(newsIn(retry, voice)).toContain("Playback failed");
  });

  it("is only Halo's side of a lesson", () => {
    const before = inLesson({ turns: [] });
    expect(newsIn(before, inLesson({ turns: [{ who: "you", text: "101?" }] }))).toBe("");
    expect(newsIn(before, inLesson({ turns: [{ who: "you", text: "101?" }, { who: "halo", text: "Right." }] }))).toBe("Right.");
  });

  it("repeats a result only when the fix was checked again", () => {
    const checked = (checks: number) => inLesson({ challenge: { ...answered.challenge!, status: "still-there", message: "Still in the loop.", checks } });
    expect(newsIn(checked(1), checked(1))).toBe("");
    expect(newsIn(checked(1), checked(2))).toBe("Still in the loop.");
  });

  it("is the question, when the learner had to wait for it", () => {
    const preparing = inLesson({ preparing: true, answered: false, turns: [], question: "Looking at the code…" });
    const asked = inLesson({ answered: false, turns: [] });
    expect(newsIn(base, preparing)).toBe("Looking at the code…");
    expect(newsIn(preparing, { ...preparing })).toBe("");
    expect(newsIn(preparing, asked)).toBe(answered.question);
  });

  it("does not read a new lesson over the learner", () => {
    expect(newsIn(base, inLesson())).toBe("");
  });
});
