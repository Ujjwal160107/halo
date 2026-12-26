/**
 * A stand-in for the extension host. It loads the real panel, adds the topic list beside it and replies
 * to its messages with synthetic data. Run `node scripts/preview.mjs`. Nothing here ships in the extension.
 */
import type { FromView, ToView } from "../../src/shared/view";
import { STRINGS } from "../../src/webview/strings";
import { createTopicList } from "../../src/webview/topic-list";
import type { TopicAction } from "../../src/webview/topic-state";
import { ANSWERS, SCENARIOS, answered, fixed, ready, type PreviewState } from "./fixtures";

type Message = FromView | TopicAction;

const query = new URLSearchParams(location.search);
const pick = <T extends string>(name: string, fallback: T) => (query.get(name) ?? fallback) as T;
const log: Message[] = [];
let state: PreviewState = { ...SCENARIOS[pick("scenario", "ready")]!, language: pick("language", "english") };

const app = document.getElementById("app")!;
document.body.className = pick("theme", "vscode-dark");
app.style.width = `${pick("width", "320")}px`;

const topics = createTopicList(app.dataset.mascot!, receive);

function show(change: Partial<PreviewState> = {}): void {
  state = { ...state, ...change };
  // Same order as the integrated panel: main.ts redraws, then the topic list.
  window.dispatchEvent(new MessageEvent("message", { data: { type: "state", state } }));
  topics.update({ ...state, lessonOpen: !!state.lesson, extra: renderProgress() });
}

function renderProgress(): HTMLElement[] {
  return state.progress.map((p) => Object.assign(document.createElement("p"), { textContent: `${p.title}: ${STRINGS[state.language].status[p.status]}` }));
}

/** Two seconds of a quiet tone, standing in for Bulbul. */
function tone(): string {
  const rate = 8000;
  const samples = rate * 2;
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
  show({ activity: "thinking", lesson: { ...state.lesson!, turns: [...state.lesson!.turns, { who: "you", text, seconds }] } });
  setTimeout(() => {
    show({ activity: "idle", lesson: { ...answered, turns: [...state.lesson!.turns, answered.turns[1]!] }, progress: [{ title: answered.title, status: "understood" }] });
    if (state.speakReplies) post({ type: "play", audio: tone() });
  }, 700);
}

// A made-up level, so the waveform can be seen without a microphone.
setInterval(() => state.activity === "listening" && post({ type: "level", level: Math.random() }), 100);

/** The current chats with no topic picked. */
function unasked(): typeof ready {
  const { status, selected, match, chats } = state.chat?.status === "ready" ? state.chat : ready;
  return { status, selected, match, chats };
}

function receive(message: Message): void {
  log.push(message);
  switch (message.type) {
    case "ready":
      return show();
    case "language":
      return show({ language: message.language });
    case "speakReplies":
      return show({ speakReplies: message.on });
    case "addKey":
      return show({ hasKey: true, notice: undefined, noticeAboutKey: false });
    case "connect":
      return show({ agent: "ready" });
    case "example":
      return show({ lesson: SCENARIOS.lesson!.lesson });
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
      setTimeout(() => show({ lesson: fixed, progress: [{ title: fixed.title, status: "practised" }] }), 900);
      return;
    }
    case "refreshChats":
      show({ chat: { status: "loading" } });
      setTimeout(() => show({ chat: ready }), 700);
      return;
    case "selectChat":
      return show({ chat: { ...unasked(), selected: message.id, match: "chosen" } });
    case "explainTopic": {
      const asked = { ...unasked(), topic: message.topic };
      show({ chat: asked });
      // Like the host, drop the answer if the learner has moved on.
      setTimeout(() => state.chat === asked && show({ chat: { ...asked, answer: ANSWERS[state.language] } }), 900);
    }
  }
}

Object.assign(window, { acquireVsCodeApi: () => ({ postMessage: receive }), preview: { log, show, scenarios: SCENARIOS } });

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
control("scenario", Object.keys(SCENARIOS), "ready");
control("theme", ["vscode-dark", "vscode-light", "vscode-high-contrast"], "vscode-dark");
control("width", ["240", "320", "460"], "320");
control("language", ["english", "hinglish"], "english");

// main.ts starts as soon as it loads, so it comes last.
void import("../../src/webview/main").then(() => app.querySelector("header")!.after(topics.element));
