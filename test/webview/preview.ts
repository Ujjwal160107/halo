/** Synthetic extension host for the production sidebar. */
import type { FromView as Message, ToView } from "../../src/shared/view";
import { LANGUAGES } from "../../src/webview/strings";
import { ANSWERS, LESSONS, SCENARIOS, answered, conceptLesson, fixed, ready, recalling, unsure, type PreviewState } from "./fixtures";


const query = new URLSearchParams(location.search);
const pick = <T extends string>(name: string, fallback: T) => (query.get(name) ?? fallback) as T;
const log: Message[] = [];
const language = pick("language", "english");
const scenario = pick("scenario", "ready");
let state: PreviewState = { ...(LESSONS[scenario]?.(language) ?? SCENARIOS[scenario]!), language };
/** Set by a test: the host does nothing, as when a confirmation is cancelled or an example cannot be opened. */
const answers = { cancel: false };
const concept = LESSONS[scenario] && state.lesson?.id;

const app = document.getElementById("app")!;
document.body.className = pick("theme", "vscode-dark");
app.style.width = `${pick("width", "320")}px`;


function show(change: Partial<PreviewState> = {}): void {
  state = { ...state, ...change };
  window.dispatchEvent(new MessageEvent("message", { data: { type: "state", state } }));
}

/** A quiet tone, standing in for Bulbul. */
function tone(seconds = 2): string {
  const rate = 8000;
  const samples = rate * seconds;
  const wav = new DataView(new ArrayBuffer(44 + samples));
  const text = (at: number, value: string) => [...value].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  wav.setUint32(4, 36 + samples, true);
  text(8, "WAVEfmt ");
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, rate, true);
  wav.setUint32(28, rate, true);
  wav.setUint16(32, 1, true);
  wav.setUint16(34, 8, true);
  text(36, "data");
  wav.setUint32(40, samples, true);
  for (let i = 0; i < samples; i++) wav.setUint8(44 + i, 128 + Math.round(8 * Math.sin((i * 2 * Math.PI * 330) / rate)));
  return btoa(String.fromCharCode(...new Uint8Array(wav.buffer)));
}

const post = (data: ToView) => void window.dispatchEvent(new MessageEvent("message", { data }));

function reply(text: string, seconds?: number): void {
  const current = state.lesson!;
  const answer = { who: "you" as const, text, seconds };
  show({ activity: "thinking", lesson: { ...current, turns: [...current.turns, answer] } });
  setTimeout(() => {
    if (state.lesson?.id !== current.id) return;
    const lesson = current.id === concept ? conceptLesson(concept, state.language, answer)
      : { ...answered, turns: [...state.lesson.turns, answered.turns[1]!] };
    show({ activity: "idle", lesson, progress: [{ title: lesson.title, status: lesson.status! }] });
    if (state.hasKey && state.speakReplies) post({ type: "play", audio: tone() });
  }, 700);
}

// A made-up level, so the waveform can be seen without a microphone.
const studying = () => (state.chat?.status === "ready" && state.chat.study) || { replies: [] };
setInterval(() => (state.activity === "listening" || studying().mic === "listening") && post({ type: "level", level: Math.random() }), 100);

/** The current chats with no topic picked. */
function unasked(): typeof ready {
  const { status, selected, match, finding, chats } = state.chat?.status === "ready" ? state.chat : ready;
  return { status, selected, match, finding, chats };
}

function receive(message: Message): void {
  log.push(message);
  switch (message.type) {
    case "ready":
      return show();
    case "language": {
      const { lesson } = state;
      if (lesson && lesson.id === concept) {
        const translated = conceptLesson(concept, message.language, lesson.answered ? lesson.turns[0] : undefined, lesson.challenge?.status);
        if (!lesson.answered) translated.turns = lesson.turns;
        return show({ language: message.language, lesson: translated });
      }
      return show({ language: message.language });
    }
    case "speakReplies":
      return show({ speakReplies: message.on });
    case "addKey":
      return show({ hasKey: true, freeAccess: state.freeAccess && "on", notice: undefined, noticeAboutKey: false });
    case "connect":
    case "connectCodex":
      return answers.cancel ? undefined : show({ agent: "ready" });
    case "raceExample":
      return show({ lesson: { ...SCENARIOS["last item"]!.lesson!, asked: true, answered: false, turns: [], picture: undefined, challenge: undefined } });
    case "next":
      return show({ lesson: undefined, waiting: 0 });
    case "reveal":
      return reply(unsure[state.language]);
    case "example":
      return answers.cancel ? undefined : show({ lesson: { ...SCENARIOS.lesson!.lesson!, asked: true } });
    case "recall":
      return show({ lesson: { ...recalling, asked: true }, recall: undefined });
    case "pickQuiz": {
      const { chat, topicRecall } = state;
      const study = chat?.status === "ready" ? chat.study : undefined;
      const { quizId, index } = message;
      const quiz = topicRecall?.quiz.quizId === quizId ? topicRecall.quiz : study?.quiz;
      if (!quiz || quiz.quizId !== quizId || quiz.picked) return;
      const answered = { ...quiz, picked: { index, right: index === quiz.correct } };
      if (topicRecall?.quiz === quiz) return show({ topicRecall: { ...topicRecall, quiz: answered } });
      if (chat?.status === "ready" && study) return show({ chat: { ...chat, study: { ...study, quiz: answered } } });
      return;
    }
    case "askTopic":
    case "quizTopic": {
      const chat = state.chat;
      if (chat?.status !== "ready") return;
      const study = chat.study ?? { replies: [] };
      if (message.type === "askTopic") return show({ chat: { ...chat, study: { ...study, replies: [...study.replies, {
        question: message.text, answer: "A shorter TTL reduces the stale window but adds more reads.",
      }] } } });
      return show({ chat: { ...chat, study: { ...study, quiz: {
        quizId: "study-demo",
        question: "What if a cached value expires?", options: ["The app must fetch it", "It refreshes itself"],
        correct: 0, reason: "Expiry removes access to the cached copy.",
      } } } });
    }
    case "micTopic": {
      const { chat } = state;
      if (chat?.status !== "ready") return;
      const { id, topic } = message;
      const study = (mic?: "listening" | "transcribing") => show({ chat: { ...chat, study: { ...studying(), mic } } });
      if (studying().mic !== "listening") return study("listening");
      study("transcribing");
      setTimeout(() => {
        study();
        receive({ type: "askTopic", id, topic, text: "When should I not use a cache?" });
      }, 700);
      return;
    }
    case "stopTopic":
      if (state.chat?.status === "ready" && studying().mic) show({ chat: { ...state.chat, study: { ...studying(), mic: undefined } } });
      return post({ type: "stop" });
    case "hearTopic":
    case "hear":
      return post({ type: "play", audio: tone() });
    case "answer":
      post({ type: "stop" });
      return reply(message.text);
    case "mic":
      post({ type: "stop" });
      if (state.activity !== "listening") return show({ activity: "listening" });
      show({ activity: "transcribing" });
      setTimeout(() => reply("One for the orders, then one each. So 101?", 6), 700);
      return;
    case "sandbox": {
      const lesson = state.lesson!;
      show({ lesson: { ...lesson, challenge: { ...lesson.challenge!, status: "open" } } });
      // As if the learner fixed the copy and saved it.
      setTimeout(() => {
        if (state.lesson?.id !== lesson.id) return;
        const result = lesson.id === concept ? conceptLesson(concept, state.language, lesson.turns[0], "fixed") : fixed;
        show({ lesson: result, progress: [{ title: result.title, status: "practised" }] });
      }, 900);
      return;
    }
    case "refreshChats":
      show({ chat: { status: "loading" } });
      setTimeout(() => show({ chat: ready }), 700);
      return;
    case "selectChat":
      post({ type: "stop" });
      return show({ chat: { ...unasked(), selected: message.id, match: "chosen" } });
    case "explainTopic": {
      const asked = { ...unasked(), topic: message.topic, stage: "reading" as const };
      show({ chat: asked });
      // Like the host, drop the answer if the learner has moved on.
      setTimeout(() => state.chat === asked && show({ chat: { ...asked, answer: ANSWERS[state.language] } }), 900);
    }
  }
}

Object.assign(window, { acquireVsCodeApi: () => ({ postMessage: receive }), preview: { log, show, tone, state: () => state, answers, scenarios: SCENARIOS, lessons: Object.keys(LESSONS) } });

const bar = document.getElementById("controls")!;
const control = (name: string, values: string[], fallback: string) => {
  const select = document.createElement("select");
  select.setAttribute("aria-label", name);
  for (const value of values) select.add(new Option(value, value, false, value === pick(name, fallback)));
  select.onchange = () => {
    query.set(name, select.value);
    location.search = query.toString();
  };
  bar.append(select);
};
control("scenario", [...Object.keys(SCENARIOS), ...Object.keys(LESSONS)], "ready");
control("theme", ["vscode-dark", "vscode-light", "vscode-high-contrast", "vscode-high-contrast-light"], "vscode-dark");
control("width", ["240", "260", "320", "460"], "320");
control("language", Object.keys(LANGUAGES), "english");

// main.ts starts as soon as it loads, so it comes last.
void import("../../src/webview/main");
