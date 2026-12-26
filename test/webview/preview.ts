/**
 * A stand-in for the extension host. It loads the real panel, adds the topic list beside it and replies
 * to its messages with synthetic data. Run `node scripts/preview.mjs`. Nothing here ships in the extension.
 */
import { STRINGS } from "../../src/webview/strings";
import { createTopicList, type ChatState } from "../../src/webview/topic-list";
import { ANSWERS, SCENARIOS, fixed, ready, type PreviewState } from "./fixtures";

type Message = { type: string; id?: string; topic?: string; language?: PreviewState["language"]; on?: boolean };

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

const chatNow = () => (state.chat?.status === "ready" ? state.chat : ready);
const without = ({ topic, answer, error, ...chat }: typeof ready): ChatState => chat;

function receive(message: Message): void {
  log.push(message);
  if (message.type === "ready") show();
  else if (message.type === "language") show({ language: message.language });
  else if (message.type === "speakReplies") show({ speakReplies: message.on });
  else if (query.has("still")) return;
  else if (message.type === "refreshChats") {
    show({ chat: { status: "loading" } });
    setTimeout(() => show({ chat: ready }), 700);
  } else if (message.type === "selectChat") show({ chat: { ...without(chatNow()), selected: message.id!, match: "chosen" } as ChatState });
  else if (message.type === "explainTopic") {
    const asked: ChatState = { ...without(chatNow()), topic: message.topic } as ChatState;
    show({ chat: asked });
    // Like the host, drop the answer if the learner has moved on.
    setTimeout(() => state.chat === asked && show({ chat: { ...asked, answer: ANSWERS[state.language] } as ChatState }), 900);
  } else if (message.type === "addKey") show({ hasKey: true });
  else if (message.type === "connect") show({ agent: "ready" });
  else if (message.type === "sandbox") {
    const { lesson } = state;
    show({ lesson: { ...lesson!, challenge: { ...lesson!.challenge!, status: "open" } } });
    // As if the learner fixed the copy and saved it.
    setTimeout(() => show({ lesson: fixed, progress: [{ title: fixed.title, status: "practised" }] }), 900);
  } else if (message.type === "example") show({ lesson: SCENARIOS.lesson!.lesson });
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
