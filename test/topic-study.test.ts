import { describe, expect, it, vi } from "vitest";
import { NoRecorder, type Microphone } from "../src/app/dictation";
import { Reviews } from "../src/app/reviews";
import { TopicStudy } from "../src/app/topic-study";
import type { Sarvam } from "../src/app/mentor";
import { SarvamClient, SarvamError, guarded } from "../src/sarvam/client";

function setup() {
  const chat = vi.fn().mockResolvedValue("An expired value is unavailable.");
  const choose = vi.fn().mockResolvedValue({ choice: "right", confidence: 0.99 });
  const speak = vi.fn().mockResolvedValue("wav");
  const play = vi.fn();
  const settings = { current: true, auto: false };
  const transcribe = vi.fn().mockResolvedValue("Why expire it?");
  const stop = vi.fn().mockResolvedValue({ wav: new Uint8Array([1]), seconds: 3 });
  const microphone = { record: vi.fn<Microphone["record"]>(async (onLevel) => (onLevel(0.5), { stop })), level: vi.fn() };
  const client = { write: chat, choose, speak, transcribe } as unknown as Sarvam;
  const study = new TopicStudy({
    id: "codex/demo", topic: "Redis", language: "english",
    line: { text: "A fast store", speech: "A fast store" }, explanation: "A fast store", conversation: "Redis for stock",
  }, () => client, () => settings.current, vi.fn(), play, () => settings.auto, microphone);
  return { study, transcribe, stop, microphone, chat, choose, speak, play, settings, client };
}

it("answers follow-ups before a quiz, with recent discussion and without leaking the excerpt into the view", async () => {
  const { study, chat, speak, play, settings } = setup();
  await study.request("Why expire it?");
  expect(speak).not.toHaveBeenCalled();
  settings.auto = true;
  await study.request("And then?");
  const input = JSON.parse(chat.mock.calls[2]![0][1].content);
  expect(input).toMatchObject({
    conversation: "Redis for stock", explanation: "A fast store", question: "And then?", recent: [{ question: "Why expire it?" }],
  });
  expect(JSON.stringify(study.view)).not.toContain("Redis for stock");
  expect(play).toHaveBeenCalledWith({ audio: "wav", voice: expect.any(Number), part: 0, more: false });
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
  expect(study.view.quiz).toEqual({ ...q, quizId: expect.any(String) });
  const shown = study.view.quiz;
  await study.request();
  expect(study.view.quiz).toBe(shown);
});

it.each([0, 1])("grades only the first choice (%i) against the displayed quiz", async (index) => {
  const { study, chat } = setup();
  const quiz = { question: "What happens on expiry?", options: ["Miss", "Refill"], correct: 0, reason: "The value expires." };
  chat.mockResolvedValueOnce(JSON.stringify(quiz));
  await study.request();
  const saveTopics = vi.fn().mockResolvedValue(undefined);
  const reviews = new Reviews({ topics: () => [], saveTopics }, () => new Date());
  const pick = { type: "pickQuiz" as const, quizId: study.view.quiz!.quizId, index, correct: index };
  await Promise.all([reviews.pick(pick, study), reviews.pick({ ...pick, index: 1 - index }, study)]);
  expect(saveTopics).toHaveBeenCalledTimes(1);
  expect(saveTopics.mock.calls[0]![0]).toEqual([{
    title: "Redis", language: "english", status: index === 0 ? "understood" : "met",
    quiz, at: expect.any(String), recall: { at: expect.any(String), step: 1 - index },
  }]);
});

it("drops an older recall once the same topic is answered in a new quiz", async () => {
  const { study, chat } = setup();
  const quiz = { question: "What happens on expiry?", options: ["Miss", "Refill"], correct: 0, reason: "The value expires." };
  chat.mockResolvedValueOnce(JSON.stringify(quiz));
  await study.request();
  const at = "2026-01-01T00:00:00.000Z";
  const old = { title: "REDIS", language: "hindi", quiz: { ...quiz, question: "पुराना?" }, status: "met", at, recall: { at, step: 0 } };
  const saveTopics = vi.fn().mockResolvedValue(undefined);
  const reviews = new Reviews({ topics: () => [old], saveTopics }, () => new Date());
  reviews.start({});
  const { quizId } = reviews.view({}, false).topicRecall!.quiz;
  await reviews.pick({ type: "pickQuiz", quizId: study.view.quiz!.quizId, index: 0 }, study);
  expect(reviews.view({}, false).topicRecall).toBeUndefined();
  await reviews.pick({ type: "pickQuiz", quizId, index: 1 }, study);
  expect(saveTopics).toHaveBeenCalledTimes(1);
  expect(saveTopics.mock.calls[0]![0]).toEqual([expect.objectContaining({ language: "english", status: "understood" })]);
});

it("reports a failed save, and forgets nothing it could not delete", async () => {
  const { study, chat } = setup();
  const quiz = { question: "What happens on expiry?", options: ["Miss", "Refill"], correct: 0, reason: "The value expires." };
  chat.mockResolvedValueOnce(JSON.stringify(quiz));
  await study.request();
  const reviews = new Reviews({ topics: () => [], saveTopics: () => Promise.reject(new Error("disk full")) }, () => new Date());
  await expect(reviews.pick({ type: "pickQuiz", quizId: study.view.quiz!.quizId, index: 0 }, study)).rejects.toThrow("disk full");
  expect(study.view.quiz!.picked).toEqual({ index: 0, right: true });
  await expect(reviews.forget()).rejects.toThrow("disk full");
  expect(reviews.view({}, false).progress).toEqual([{ title: "Redis", status: "understood" }]);
});

it("speaks the original Hindi script, cancels pending audio and can retry failures", async () => {
  const { study, speak, play } = setup();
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
  const left = setup();
  const old = left.study.listen(0);
  left.settings.current = false;
  await old;
  expect(left.play).not.toHaveBeenCalled();
});

describe("reading a long explanation", () => {
  const PARTS = ["What it is.", "How it works.", "What it costs."];
  function reading() {
    const all = setup();
    all.study.context.line.speech = PARTS.join("\n\n");
    all.speak.mockImplementation(async (text: string) => `wav: ${text}`);
    const asked = () => all.speak.mock.calls.map(([text]) => text);
    /** The panel says the newest clip, or an earlier one, has started. */
    const reports = (clip = all.play.mock.lastCall![0]) => all.study.clipPlaying(clip.voice, clip.part);
    return { ...all, asked, reports };
  }
  const clip = (part: number) => ({ audio: `wav: ${PARTS[part]}`, voice: expect.any(Number), part, more: part < 2 });
  /** Lets everything that is not waiting for a held request finish. */
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it("fetches each paragraph only once the one before it plays, in order", async () => {
    const { study, play, asked, reports } = reading();
    await study.listen(0);
    expect(asked()).toEqual(PARTS.slice(0, 1));
    expect(study.view.loadingVoice).toBeUndefined();
    await Promise.all([reports(), reports()]);
    expect(asked()).toEqual(PARTS.slice(0, 2));
    await reports();
    await reports();
    expect(asked()).toEqual(PARTS);
    expect(play.mock.calls).toEqual([[clip(0)], [clip(1)], [clip(2)]]);
  });

  it("replays what was fetched and pays only for the rest", async () => {
    const { study, play, asked, reports } = reading();
    await study.listen(0);
    await reports();
    study.stop();
    await study.listen(0);
    await reports();
    expect(asked()).toEqual(PARTS.slice(0, 2));
    expect(play).toHaveBeenLastCalledWith(clip(1));
    await reports();
    expect(asked()).toEqual(PARTS);
    // Something else in between does not lose them.
    await study.request("Why?");
    await study.listen(1);
    await study.listen(0);
    expect(asked()).toHaveLength(4);
  });

  it.each(["between clips", "while one is on its way"])("asks for nothing more once stopped %s", async (when) => {
    const { study, play, asked, reports } = reading();
    await study.listen(0);
    const fetching = when === "between clips" ? undefined : reports();
    study.stop();
    await fetching;
    const before = asked().length;
    await reports();
    expect(asked()).toHaveLength(before);
    expect(play).toHaveBeenCalledExactlyOnceWith(clip(0));
  });

  it("asks for nothing more once the topic is left, hidden or in another language", async () => {
    const { study, settings, asked, reports } = reading();
    await study.listen(0);
    settings.current = false;
    await reports();
    expect(asked()).toHaveLength(1);
  });

  it("says so when a later paragraph fails, keeps the text, and carries on from there next time", async () => {
    const { study, speak, play, asked, reports } = reading();
    await study.request("Why?");
    await study.listen(0);
    speak.mockRejectedValueOnce(new SarvamError("busy", "busy"));
    await reports();
    expect(study.view).toMatchObject({ problem: { kind: "voice", reason: "busy" }, replies: [{ question: "Why?" }] });
    expect(study.context.line.text).toBe("A fast store");
    // The panel stops waiting for it.
    expect(play).toHaveBeenLastCalledWith({ voice: expect.any(Number), part: 1 });
    await reports();
    expect(asked()).toHaveLength(2);
    await study.listen(0);
    expect(study.view.problem).toBeUndefined();
    await reports();
    expect(asked()).toEqual([PARTS[0], PARTS[1], PARTS[1]]);
    expect(play).toHaveBeenLastCalledWith(clip(1));
  });

  it("does not pay again for a paragraph that is on its way when the learner starts over", async () => {
    const { study, speak, play, asked, reports } = reading();
    await study.listen(0);
    let deliver!: (audio: string) => void;
    speak.mockReturnValueOnce(new Promise((resolve) => (deliver = resolve)));
    const first = reports();
    study.stop();
    await study.listen(0);
    const second = reports();
    await settle();
    expect(asked()).toEqual(PARTS.slice(0, 2));
    deliver("wav: How it works.");
    await Promise.all([first, second]);
    expect(play.mock.calls).toEqual([[clip(0)], [clip(0)], [clip(1)]]);
  });

  /** A real client whose first request is refused as busy, so it waits and tries again. */
  function busyFirst() {
    const { study: { context }, microphone } = setup();
    const send = vi.fn(async () => Response.json({ audios: ["wav"] })).mockImplementationOnce(async () => new Response("", { status: 503 }));
    const play = vi.fn();
    const study = new TopicStudy(context, (allowed) => new SarvamClient({ apiKey: "fake", fetch: guarded(allowed, send), retryDelayMs: 20 }),
      () => true, vi.fn(), play, () => false, microphone);
    return { study, send, play };
  }

  it("lets a request go on for the newer voice that waits for it, and for nobody else", async () => {
    const reused = busyFirst();
    const old = reused.study.listen(0);
    await settle();
    reused.study.stop();
    await Promise.all([old, reused.study.listen(0)]);
    expect(reused.send).toHaveBeenCalledTimes(2);
    expect(reused.play).toHaveBeenCalledTimes(1);
    expect(reused.study.view.problem).toBeUndefined();

    const left = busyFirst();
    const stopped = left.study.listen(0);
    await settle();
    left.study.stop();
    await stopped;
    expect(left.send).toHaveBeenCalledTimes(1);
    await left.study.listen(0);
    expect(left.play).toHaveBeenCalledTimes(1);
  });

  it("ignores a repeated report of a clip that is behind it", async () => {
    const { study, play, asked, reports } = reading();
    await study.listen(0);
    const first = play.mock.lastCall![0];
    await reports();
    await reports(first);
    expect(asked()).toEqual(PARTS.slice(0, 2));
    await reports();
    expect(asked()).toEqual(PARTS);
  });

  it("ignores what an older voice reports, from another topic too", async () => {
    const { study, play, asked, reports } = reading();
    await study.listen(0);
    const old = play.mock.lastCall![0];
    await study.listen(0);
    await reports(old);
    expect(asked()).toHaveLength(1);
    study.voiceStopped(old.voice);
    await reports();
    expect(asked()).toHaveLength(2);
    study.voiceStopped(play.mock.lastCall![0].voice);
    await reports();
    expect(asked()).toHaveLength(2);

    const other = reading();
    await other.study.listen(0);
    other.study.voiceStopped(play.mock.lastCall![0].voice);
    await other.reports();
    expect(other.asked()).toHaveLength(2);
  });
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
    () => allowed, vi.fn(), play, () => true, setup().microphone);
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
  for (let draft = 0; draft < 2; draft++) chat.mockRejectedValueOnce(new Error("No verified answer"));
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
    for (let draft = 0; draft < 2; draft++) chat.mockRejectedValueOnce(new SarvamError("credits", "out of credits"));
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
  expect(play).toHaveBeenCalledExactlyOnceWith({ audio: "reply", voice: expect.any(Number), part: 0, more: false });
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

describe("asking aloud", () => {
  it("asks what was said, with the topic as a hint for the transcript", async () => {
    const { study, transcribe } = setup();
    await study.toggleMic();
    expect(study.view.mic).toBe("listening");
    await study.toggleMic();
    expect(transcribe).toHaveBeenCalledWith(new Uint8Array([1]), "en-IN", ["Redis"]);
    expect(study.view.mic).toBeUndefined();
    expect(study.view.replies).toMatchObject([{ question: "Why expire it?" }]);
  });

  it("does not record while an answer is coming, or speak and ask while recording", async () => {
    const { study, microphone, speak, chat } = setup();
    const asking = study.request("Why?");
    await study.toggleMic();
    expect(microphone.record).not.toHaveBeenCalled();
    await asking;
    chat.mockClear();
    await study.toggleMic();
    await study.listen(0);
    await study.request();
    expect(speak).not.toHaveBeenCalled();
    expect(chat).not.toHaveBeenCalled();
  });

  it("asks once when the time limit and the learner both stop it", async () => {
    const { study, microphone, transcribe } = setup();
    await study.toggleMic();
    const [, onEnd] = microphone.record.mock.calls[0]!;
    onEnd();
    await study.toggleMic();
    await vi.waitFor(() => expect(study.view.replies).toHaveLength(1));
    expect(transcribe).toHaveBeenCalledTimes(1);
  });

  it("closes the microphone and sends nothing once the topic is left", async () => {
    const { study, stop, transcribe, settings } = setup();
    await study.toggleMic();
    study.closeStaleMic();
    expect(study.view.mic).toBe("listening");
    settings.current = false;
    study.closeStaleMic();
    expect(study.view.mic).toBeUndefined();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("drops a transcript that arrives after the topic is left", async () => {
    const { study, transcribe, chat } = setup();
    let deliver!: (text: string) => void;
    transcribe.mockReturnValue(new Promise((resolve) => (deliver = resolve)));
    await study.toggleMic();
    const finishing = study.toggleMic();
    await vi.waitFor(() => expect(transcribe).toHaveBeenCalled());
    study.closeMic();
    deliver("Too late");
    await finishing;
    expect(chat).not.toHaveBeenCalled();
    expect(study.view.replies).toEqual([]);
  });

  it("cancels when it is stopped before the microphone has opened", async () => {
    const { study, microphone, stop, transcribe } = setup();
    let open!: () => void;
    microphone.record.mockReturnValue(new Promise((resolve) => (open = () => resolve({ stop }))));
    const opening = study.toggleMic();
    await study.toggleMic();
    expect(study.view.mic).toBeUndefined();
    open();
    await opening;
    expect(stop).toHaveBeenCalledTimes(1);
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("listens only once sound arrives, and an earlier stop is not a failure", async () => {
    const { study, microphone, stop, transcribe } = setup();
    let sound!: (level: number) => void;
    microphone.record.mockImplementation(async (onLevel) => (sound = onLevel, { stop }));
    await study.toggleMic();
    expect(study.view.mic).toBe("opening");
    await study.toggleMic();
    expect(study.view).toEqual({ replies: [] });
    expect(stop).toHaveBeenCalledTimes(1);
    sound(0.5);
    expect(study.view.mic).toBeUndefined();
    await study.toggleMic();
    sound(0.5);
    expect(study.view.mic).toBe("listening");
    expect(microphone.level).toHaveBeenCalledTimes(1);
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("explains a recorder that gives up before any sound", async () => {
    const { study, microphone, stop } = setup();
    stop.mockRejectedValue(new Error("no microphone"));
    microphone.record.mockImplementation(async () => ({ stop }));
    await study.toggleMic();
    microphone.record.mock.calls[0]![1]();
    await vi.waitFor(() => expect(study.view.problem).toMatchObject({ kind: "mic", text: expect.stringContaining("no microphone") }));
  });

  it("keeps the spoken question when it could not be answered", async () => {
    const { study, chat } = setup();
    for (let draft = 0; draft < 2; draft++) chat.mockRejectedValueOnce(new SarvamError("busy", "busy"));
    await study.toggleMic();
    await study.toggleMic();
    expect(study.view).toMatchObject({ heard: "Why expire it?", problem: { kind: "question", reason: "busy" }, replies: [] });
    await study.request("Why expire it?");
    expect(study.view.heard).toBeUndefined();
    expect(study.view.replies).toHaveLength(1);
  });

  it("says what went wrong, and forgets it at the next try", async () => {
    const { study, microphone, stop, transcribe } = setup();
    const attempt = async () => { await study.toggleMic(); await study.toggleMic(); return study.view.problem; };
    stop.mockResolvedValueOnce({ wav: new Uint8Array(), seconds: 0.2 });
    expect(await attempt()).toEqual({ kind: "mic", text: "I did not hear anything. Try again or type." });
    expect(transcribe).not.toHaveBeenCalled();
    stop.mockRejectedValueOnce(new Error("device busy"));
    expect(await attempt()).toEqual({ kind: "mic", text: "The microphone did not work. You can type for now. (device busy)" });
    transcribe.mockRejectedValueOnce(new SarvamError("credits", "credits"));
    expect(await attempt()).toEqual({ kind: "question", reason: "credits" });
    transcribe.mockRejectedValueOnce(new SarvamError("rejected", "rejected"));
    expect(await attempt()).toEqual({ kind: "mic", text: "I could not make that out. Try again or type." });
    microphone.record.mockRejectedValueOnce(new NoRecorder("noRecorderMac"));
    await study.toggleMic();
    expect(study.view.problem).toMatchObject({ kind: "mic", text: expect.stringContaining("brew install sox") });
    expect(await attempt()).toBeUndefined();
  });
});
