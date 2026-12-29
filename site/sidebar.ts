/** Plays one recorded lesson through the real sidebar. It stands in for the extension host, and nothing here calls Sarvam. */
import type { ChatView, FromView, Language, ToView, TopicStage, TopicStudyView, ViewState } from "../src/shared/view";
import recorded from "./lesson.json";
import { loadClip } from "./voice";

const TOPIC = "Debouncing";
const CHAT = "claude/recorded";
const STAGES: TopicStage[] = ["reading", "checking", "translating"];
const STAGE_MS = 800;

/** Said when someone asks what was not recorded. */
const ONLY_RECORDED: Record<Language, string> = {
  hinglish: "Yeh recorded lesson hai, isliye yahan ek hi sawaal ka jawab hai. Apne sawaal poochhne ke liye Halo install karo.",
  hindi: "यह recorded lesson है, इसलिए यहाँ एक ही सवाल का जवाब है। अपने सवाल पूछने के लिए Halo install करो।",
  english: "This is a recorded lesson, so it can answer only one question. Install Halo to ask your own.",
};

let language: Language = "hinglish";
let speakReplies = true;
let stage: TopicStage | undefined;
let answered = false;
let replied = false;
let quizShown = false;
let picked: number | undefined;
let pending: TopicStudyView["pending"];
let problem: TopicStudyView["problem"];
let loadingVoice: number | undefined;
/** Goes up when a voice starts or stops, so a clip that loads too late stays quiet. */
let voice = 0;

const lesson = () => recorded[language];
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const post = (data: ToView) => void window.dispatchEvent(new MessageEvent("message", { data }));

function study(): TopicStudyView {
  const { question, reply, quiz } = lesson();
  return {
    replies: replied ? [{ question, answer: reply }] : [],
    quiz: quizShown ? { ...quiz, quizId: "recorded", picked: picked === undefined ? undefined : { index: picked, right: picked === quiz.correct } } : undefined,
    pending,
    problem,
    loadingVoice,
  };
}

function chat(): ChatView {
  return {
    status: "ready",
    chats: [{ id: CHAT, source: "claude", modified: Date.now(), labels: [TOPIC] }],
    selected: CHAT,
    match: "title",
    finding: "ai",
    ...(stage || answered ? { topic: TOPIC, stage, ...(answered && { answer: lesson().lesson, study: study() }) } : { fresh: [TOPIC] }),
  };
}

function show(): void {
  const state: ViewState = {
    agent: "ready", language, hasKey: true, recordingSupported: false, speakReplies, activity: "idle", waiting: 0, chat: chat(),
    progress: answered ? [{ title: TOPIC, status: picked === lesson().quiz.correct ? "understood" : "met" }] : [],
  };
  post({ type: "state", state });
}

/** Clips by the line they read: the explanation, then the reply. Hinglish is spoken from the Hindi script, as in Halo. */
const clipName = (index: number) => `${index === 0 ? "lesson" : "reply"}-${language === "english" ? "english" : "hindi"}`;

async function hear(index: number): Promise<void> {
  const mine = ++voice;
  post({ type: "stop" });
  problem = undefined;
  loadingVoice = index;
  show();
  const audio = await loadClip(clipName(index)).catch(() => undefined);
  if (mine !== voice) return;
  loadingVoice = undefined;
  if (!audio) problem = { kind: "voice", reason: "offline" };
  show();
  if (audio) post({ type: "play", audio, voice: mine, part: 0 });
}

function hush(): void {
  voice++;
  loadingVoice = undefined;
  post({ type: "stop" });
}

async function explain(): Promise<void> {
  if (stage) return;
  hush();
  answered = replied = quizShown = false;
  picked = problem = pending = undefined;
  // It downloads while the steps show, so the voice starts with the text.
  loadClip(clipName(0)).catch(() => {});
  for (stage of STAGES) {
    show();
    await sleep(STAGE_MS);
  }
  stage = undefined;
  answered = true;
  show();
  suggest();
  if (speakReplies) await hear(0);
}

/** Types the recorded question into the box, unless the visitor has written their own. */
function suggest(): void {
  const field = document.querySelector<HTMLInputElement>("#topic-question");
  const ours = Object.values(recorded).map((each) => each.question);
  if (!field || replied || (field.value && !ours.includes(field.value))) return;
  field.value = lesson().question;
  field.dispatchEvent(new Event("input"));
}

async function ask(text: string): Promise<void> {
  if (pending || stage) return;
  problem = undefined;
  if (replied || text.trim() !== lesson().question) {
    problem = { kind: "mic", text: ONLY_RECORDED[language] };
    return show();
  }
  pending = "question";
  show();
  await sleep(STAGE_MS * 2);
  // They picked the topic again meanwhile.
  if (!pending) return;
  pending = undefined;
  replied = true;
  show();
  if (speakReplies) await hear(1);
}

function receive(message: FromView): void {
  switch (message.type) {
    case "ready":
      return show();
    case "language":
      hush();
      language = message.language;
      problem = undefined;
      show();
      return suggest();
    case "speakReplies":
      speakReplies = message.on;
      if (!speakReplies) hush();
      return show();
    case "explainTopic":
      return void explain();
    case "hearTopic":
      return void hear(message.index);
    case "stopTopic":
      hush();
      return show();
    case "askTopic":
      return void ask(message.text);
    case "quizTopic":
      quizShown = true;
      return show();
    case "pickQuiz":
      picked ??= message.index;
      return show();
  }
}

Object.assign(window, { acquireVsCodeApi: () => ({ postMessage: receive }) });

// main.ts starts as soon as it loads, so it comes last.
void import("../src/webview/main");
