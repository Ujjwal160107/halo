import { expect, it, vi } from "vitest";
import { TopicStudy } from "../src/app/topic-study";
import type { Sarvam } from "../src/app/mentor";
import { SarvamClient, SarvamError, guarded } from "../src/sarvam/client";

function setup() {
  const chat = vi.fn().mockResolvedValue("An expired value is unavailable.");
  const choose = vi.fn().mockResolvedValue({ choice: "right", confidence: 0.99 });
  const speak = vi.fn().mockResolvedValue("wav");
  const play = vi.fn();
  const settings = { current: true, auto: false };
  const client = { write: chat, choose, speak } as unknown as Sarvam;
  const study = new TopicStudy({
    id: "codex/demo", topic: "Redis", language: "english",
    line: { text: "A fast store", speech: "A fast store" }, explanation: "A fast store", conversation: "Redis for stock",
  }, () => client, () => settings.current, vi.fn(), play, () => settings.auto);
  return { study, chat, choose, speak, play, settings, client };
}

it("answers follow-ups before a quiz, with recent discussion and without leaking the excerpt into the view", async () => {
  const { study, chat, speak, play, settings } = setup();
  await study.request("Why expire it?");
  expect(speak).not.toHaveBeenCalled();
  settings.auto = true;
  await study.request("And then?");
  const input = JSON.parse(chat.mock.calls[1]![0][1].content);
  expect(input).toMatchObject({
    conversation: "Redis for stock", explanation: "A fast store", question: "And then?", recent: [{ question: "Why expire it?" }],
  });
  expect(JSON.stringify(study.view)).not.toContain("Redis for stock");
  expect(play).toHaveBeenCalledWith("wav");
  await study.listen(2);
  expect(speak).toHaveBeenCalledTimes(1);
  expect(play).toHaveBeenCalledTimes(2);
});

it("rejects malformed and unverified quizzes and keeps the follow-up route usable", async () => {
  const { study, chat, choose } = setup();
  const q = { question: "What happens on expiry?", options: ["Miss", "Refill"], correct: 0, reason: "The value expires." };
  chat.mockResolvedValueOnce(JSON.stringify({ ...q, correct: 3 })).mockResolvedValueOnce(JSON.stringify(q));
  choose.mockResolvedValueOnce({ choice: "wrong", confidence: 1 });
  await study.request();
  expect(study.view.problem).toEqual({ kind: "quiz", reason: "rejected" });
  expect(study.view.quiz).toBeUndefined();
  await study.request("Why?");
  expect(study.view.problem).toBeUndefined();
  expect(study.view.replies).toHaveLength(1);
  chat.mockResolvedValueOnce(JSON.stringify(q));
  await study.request();
  expect(study.view.quiz).toEqual(q);
});

it("speaks the original Hindi script, cancels pending audio and can retry failures", async () => {
  const { study, speak, play, settings } = setup();
  study.context.language = "hinglish";
  study.context.line.speech = "यह cache है।";
  speak.mockRejectedValueOnce(new SarvamError("offline", "offline"));
  await study.listen(0);
  expect(study.view.problem).toEqual({ kind: "voice", reason: "offline" });
  const stopped = study.listen(0);
  study.stop();
  await stopped;
  expect(play).not.toHaveBeenCalled();
  expect(speak).toHaveBeenCalledWith("यह cache है।", "hi-IN");
  const old = study.listen(0);
  settings.current = false;
  await old;
  expect(play).not.toHaveBeenCalled();
});

it("checks permission again before a voice retry and drops the superseded clip", async () => {
  let allowed = true;
  const send = vi.fn(async () => {
    allowed = false;
    return new Response("", { status: 503 });
  });
  const play = vi.fn();
  const study = new TopicStudy(setup().study.context,
    current => new SarvamClient({ apiKey: "fake", fetch: guarded(current, send), retryDelayMs: 1 }),
    () => allowed, vi.fn(), play, () => true);
  await study.listen(0);
  expect(send).toHaveBeenCalledTimes(1);
  expect(play).not.toHaveBeenCalled();
});

it("drops an old voice error as soon as the learner asks something else", async () => {
  const { study, speak } = setup();
  speak.mockRejectedValueOnce(new SarvamError("busy", "busy"));
  await study.listen(0);
  expect(study.view.problem).toEqual({ kind: "voice", reason: "busy" });
  const answer = study.request("Why expire it?");
  expect(study.view.problem).toBeUndefined();
  await answer;
  expect(study.view.replies).toHaveLength(1);
  expect(study.view.problem).toBeUndefined();
});

it("replaces a failed question with the clip failure even when both are rejected", async () => {
  const { study, chat, speak } = setup();
  chat.mockRejectedValueOnce(new Error("No verified answer"));
  await study.request("Why expire it?");
  expect(study.view.problem).toEqual({ kind: "question", reason: "rejected" });
  speak.mockRejectedValueOnce(new Error("No audio"));
  const clip = study.listen(0);
  expect(study.view.problem).toBeUndefined();
  await clip;
  expect(study.view.problem).toEqual({ kind: "voice", reason: "rejected" });
  const quiz = study.request();
  expect(study.view.problem).toBeUndefined();
  await quiz;
});

it("clears a question error when listening, including a cached replay", async () => {
  const { study, chat, speak, play } = setup();
  for (let attempt = 1; attempt <= 2; attempt++) {
    chat.mockRejectedValueOnce(new SarvamError("credits", "out of credits"));
    await study.request("Why?");
    expect(study.view.problem).toEqual({ kind: "question", reason: "credits" });
    await study.listen(0);
    expect(study.view.problem).toBeUndefined();
    expect(play).toHaveBeenCalledTimes(attempt);
  }
  expect(speak).toHaveBeenCalledTimes(1);
});

it("requests and plays a loading clip just once, then allows replay", async () => {
  const { study, speak, play } = setup();
  await Promise.all([study.listen(0), study.listen(0)]);
  expect(speak).toHaveBeenCalledTimes(1);
  expect(play).toHaveBeenCalledTimes(1);
  expect(study.view.loadingVoice).toBeUndefined();
  await study.listen(0);
  expect(speak).toHaveBeenCalledTimes(1);
  expect(play).toHaveBeenCalledTimes(2);
});

it("lets a different clip take over and ignores the earlier failure", async () => {
  const { study, speak, play } = setup();
  await study.request("Why?");
  speak.mockRejectedValueOnce(new Error("No audio")).mockResolvedValueOnce("reply");
  await Promise.all([study.listen(0), study.listen(1)]);
  expect(speak).toHaveBeenCalledTimes(2);
  expect(play).toHaveBeenCalledExactlyOnceWith("reply");
  expect(study.view.problem).toBeUndefined();
});

it("does not leave a clip failure beside a quiz that arrived", async () => {
  const { study, chat, speak } = setup();
  const q = { question: "What if it expires?", options: ["It is loaded again", "It stays", "It crashes"], correct: 0, reason: "Expired values are unavailable." };
  chat.mockResolvedValueOnce(JSON.stringify(q));
  speak.mockRejectedValueOnce(new Error("No audio"));
  await Promise.all([study.request(), study.listen(0)]);
  expect(study.view.quiz).toBeDefined();
  expect(study.view.problem).toBeUndefined();
});
