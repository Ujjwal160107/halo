import type { ChallengeStatus, Language, LessonView, SarvamFailure, Turn, ViewState } from "../../src/shared/view";
import type { ChatState } from "../../src/webview/topic-state";
import { builtIn } from "../../src/app/mentor";
import { NOTICES } from "../../src/app/phrases";
import { gradeLocally } from "../../src/core/grade";
import { sampleFinding } from "../../src/core/recall-samples";
import { CONCEPTS, lessonFor, titleOf } from "../../src/core/registry";

/** Synthetic data only. Never paste a real chat here. */
export type PreviewState = ViewState & { chat?: ChatState };

type Ready = Extract<ChatState, { status: "ready" }>;

// Today at 4:30 pm and 3:32 pm, so the times on screen stay readable.
const today = new Date().setHours(16, 30, 0, 0);
export const ready: Ready = {
  status: "ready",
  selected: "codex/demo",
  match: "recent",
  chats: [
    { id: "codex/demo", source: "codex", modified: today, labels: ["Redis", "Cache expiry", "API design"] },
    { id: "claude/other", source: "claude", modified: today - 58 * 60_000, labels: ["OAuth", "Authentication"] },
  ],
};

export const ANSWERS: Record<Language, string> = {
  english:
    "Redis can keep a copy of a recent result in memory, so your app does not ask the database for the same thing again.\n\nThe copy can go stale, which is why you give it an expiry time.\n\nFor a menu, a shorter expiry shows price changes sooner but makes the app fetch prices more often.",
  hinglish:
    "Redis recent result ki ek copy memory mein rakhta hai, taaki app ko database se wahi cheez baar-baar na maangni pade.\n\nCopy purani ho sakti hai, isliye uska expiry time set karte hain.\n\nMenu ka expiry time kam rakho toh nayi prices jaldi dikhengi, par app ko prices zyada baar laani padengi.",
  hindi:
    "Redis recent result की एक copy memory में रखता है, ताकि app को database से वही चीज़ बार-बार न माँगनी पड़े।\n\nCopy पुरानी हो सकती है, इसलिए उसका expiry time set करते हैं।\n\nMenu का expiry time कम रखो तो नए दाम जल्दी दिखेंगे, पर app को दाम ज़्यादा बार लाने पड़ेंगे।",
};

const base: PreviewState = {
  agent: "ready",
  language: "english",
  hasKey: true,
  speakReplies: true,
  activity: "idle",
  waiting: 0,
  progress: [],
  chat: ready,
};

const lesson: LessonView = {
  asked: false,
  id: "demo-lesson",
  title: "N+1 queries",
  file: "src/services/orders.ts",
  line: 14,
  written: false,
  question: "How many queries run to load 100 orders?",
  turns: [
    { who: "you", text: "I think it is just one." },
    { who: "halo", text: "Good guess, but look closer. The first query loads the orders. What happens inside the loop?" },
  ],
  answered: false,
};

/** The lesson once it has been answered, and once the learner's fix has been checked. */
const orders = { line: 6, label: "orders", repeats: false };
const unfixed = [orders, { line: 14, label: "customers", repeats: true }];
export const answered: LessonView = {
  ...lesson,
  answered: true,
  status: "understood",
  turns: [
    { who: "you", text: "One for the orders, then one each. So 101?" },
    { who: "halo", text: "Exactly right. findUnique runs again for every order. This is called the N+1 problem." },
  ],
  picture: { kind: "calls", unit: "queries", simulatedQueryMs: 10, items: "orders", sampleSize: 100, rows: unfixed },
  challenge: {
    title: "Your turn: make 101 into 2.",
    body: "The sandbox is a safe copy of this file. Your code will not change.",
    goal: "Goal: 2 queries",
    status: "ready",
    checks: 0,
  },
};
const practising: LessonView = { ...answered, challenge: { ...answered.challenge!, status: "open" } };
export const fixed: LessonView = {
  ...answered,
  status: "practised",
  picture: { kind: "calls", unit: "queries", simulatedQueryMs: 10, items: "orders", sampleSize: 100, rows: [orders, { line: 9, label: "customers", repeats: false }], originalRows: unfixed },
  challenge: { ...answered.challenge!, status: "fixed", message: "That works. 2 queries, however many orders there are." },
};
const swallowed: LessonView = {
  ...answered,
  id: "demo-swallowed",
  title: "Swallowed error",
  file: "src/services/payments.ts",
  line: 6,
  question: "If something inside try fails, how does the caller of chargeCustomer find out?",
  turns: [
    { who: "you", text: "It crashes?" },
    { who: "halo", text: "Good guess, but look closer. They never find out. An empty catch silently throws the error away." },
  ],
  picture: {
    kind: "path",
    fails: { line: 5, code: "await gateway.charge({ orderId, amount });" },
    lost: { line: 6, code: "catch (error) {}" },
    next: { line: 8, code: 'return { orderId, status: "paid" };' },
  },
  challenge: { ...answered.challenge!, title: "Your turn: make the failure visible.", goal: "Goal: failure is visible" },
};
const written: LessonView = { ...answered, id: "demo-written", title: "Stale cache", status: "met", written: true, picture: undefined, challenge: undefined };
/** A question with a scene a model wrote. */
const live: LessonView = {
  ...answered,
  live: true,
  question: "A shop owner opens the dashboard to see the latest orders. How many queries run when this loads 100 orders?",
};

const progress: ViewState["progress"] = [{ title: "Waiting one by one", status: "practised" }, { title: "N+1 queries", status: "understood" }];
const recall = { title: "Waiting one by one" };
/** A name from a real library, with nowhere to break. */
const LONG_NAME = "WebAssembly.instantiateStreaming";
/** Recall asks about Halo's own code, so there is no file to open and no fix to try. */
export const recalling: LessonView = {
  ...lesson,
  id: "demo-recall",
  title: recall.title,
  status: "practised",
  sample: `async function loadForecasts(cities) {
  const forecasts = [];
  for (const city of cities) {
    const reply = await fetch("/city/" + city);
    forecasts.push(reply);
  }
  return forecasts;
}`,
  question: "One request takes 200 ms. How many seconds do 100 cities take?",
  turns: [],
};
/** The longest built-in question, to see Devanagari wrap at heading size. */
const inHindi: LessonView = {
  ...answered,
  id: "demo-hindi",
  question: "order table में 1000 rows हैं और customerId पर index नहीं है। Match ढूँढने के लिए database को ज़्यादा से ज़्यादा कितनी rows देखनी पड़ सकती हैं?",
  turns: [
    { who: "you", text: "शायद सारी, यानी १०००?" },
    { who: "halo", text: "बिल्कुल सही। Schema में @@index([customerId]) जोड़ो और migration चलाओ, तो वह सीधा exact matches तक जा सकता है।" },
  ],
  challenge: {
    title: "अब तुम try करो: 101 को 2 बना दो।",
    body: "Sandbox इस file की safe copy है। असली code नहीं बदलेगा।",
    goal: "Goal: सिर्फ़ 2 queries",
    status: "ready",
    checks: 0,
  },
};

export const unsure = { english: "I don't know", hinglish: "Pata nahi", hindi: "पता नहीं" };

/** Use the same question, explanation, hints and practice feedback as the offline host. */
export function conceptLesson(id: string, language: Language, answer?: Turn, status: ChallengeStatus = "ready"): LessonView {
  const finding = sampleFinding(id);
  const content = lessonFor(finding, language);
  const { question, picture, challenge } = content;
  const view: LessonView = {
    ...lesson, id, title: titleOf(finding), file: `src/${finding.scopeName ?? "sample"}.ts`, line: finding.focus.line,
    question: question.text, turns: [],
  };
  if (!answer) return view;

  // In these samples a batch replaces each repeated call. Keep the comparison after the fix.
  const comparison = picture?.kind === "calls" ? {
    ...picture, originalRows: picture.rows,
    rows: picture.rows.map(row => ({ ...row, repeats: false })),
  } : undefined;
  const verdict = gradeLocally(answer.text, content) ?? "ungraded";
  const reply = builtIn({ finding, lesson: content, language }, verdict);
  return {
    ...view,
    answered: true,
    status: status === "fixed" ? "practised" : verdict === "correct" ? "understood" : "met",
    turns: [answer, { who: "halo", text: reply.text }],
    picture: status === "fixed" ? comparison : picture,
    challenge: challenge && {
      title: challenge.title, goal: challenge.goal, body: NOTICES[language].challengeBody, status,
      message: status === "fixed" ? challenge.fixed : status === "still-there" ? challenge.stillThere : undefined,
      checks: status === "fixed" || status === "still-there" ? 1 : 0,
    },
  };
}

/** Without a key the preview can exercise the whole built-in lesson without simulating a model. */
export const LESSONS: Record<string, (language: Language) => PreviewState> = {};
for (const { id } of CONCEPTS) {
  const scenario = (language: Language, answered: boolean, status?: ChallengeStatus): PreviewState => ({
    ...base, language, chat: undefined, hasKey: false,
    lesson: conceptLesson(id, language, answered ? { who: "you", text: unsure[language] } : undefined, status),
  });
  LESSONS[`concept: ${id}`] = (language) => scenario(language, false);
  LESSONS[`concept: ${id}, answered`] = (language) => scenario(language, true);
  if (lessonFor(sampleFinding(id), "english").challenge) {
    LESSONS[`concept: ${id}, failed fix`] = (language) => scenario(language, true, "still-there");
    LESSONS[`concept: ${id}, fixed`] = (language) => scenario(language, true, "fixed");
  }
}

const failed = (error: SarvamFailure): PreviewState => ({ ...base, chat: { ...ready, topic: "Redis", error } });

export const SCENARIOS: Record<string, PreviewState> = {
  ready: base,
  "last item": {
    ...base,
    lesson: {
      ...answered, id: "demo-race", title: "Race condition", file: "stock.ts", line: 17,
      question: "Both buyers read one packet in stock. How many writes can succeed?",
      turns: [{ who: "you", text: "Two" }, { who: "halo", text: "Both can write zero." }],
      picture: { kind: "race" },
      challenge: { ...answered.challenge!, title: "Sell the last item only once.", goal: "Check stock and decrement together." },
    },
  },
  "new topics": { ...base, chat: { ...ready, fresh: ["Redis", "API design"] } },
  "one chat": { ...base, chat: { ...ready, match: "title", chats: ready.chats.slice(0, 1) } },
  "long labels": {
    ...base,
    agent: "off",
    chat: {
      ...ready,
      chats: [{ ...ready.chats[0]!, labels: ["Redis", "Optimistic concurrency control in distributed databases", "TTL", "<img src=x onerror=alert(1)>", "Averyveryverylongunbrokentechnicalidentifiername"] }],
    },
  },
  "no key": { ...base, hasKey: false },
  "free offered": { ...base, agent: "off", hasKey: false, freeAccess: "offered" },
  "free offered, empty": { ...base, agent: "off", hasKey: false, freeAccess: "offered", chat: { status: "empty" } },
  "free used up": { ...failed("credits"), freeAccess: "on" },
  "no recording": { ...base, recordingSupported: false, chat: undefined, lesson },
  explaining: { ...base, chat: { ...ready, topic: "Redis", stage: "reading" } },
  "explaining, second draft": { ...base, chat: { ...ready, topic: "Redis", stage: "rewriting" } },
  "offline recall": { ...base, hasKey: false, chat: ready, topicRecall: {
    title: "Redis", language: "english", quiz: {
      quizId: "offline-demo", question: "What happens when a cached value expires?",
      options: ["The app must fetch it again", "It refreshes itself"], correct: 0, reason: "The copy is no longer available.",
    },
  } },
  "long topic names": { ...base, chat: ready, recall: { title: LONG_NAME }, progress: [{ title: LONG_NAME, status: "understood" }], topicRecall: {
    title: LONG_NAME, language: "english", quiz: {
      quizId: "long-demo", question: `What does ${LONG_NAME} return?`, options: [LONG_NAME, "A module"], correct: 0, reason: LONG_NAME,
      picked: { index: 0, right: true },
    },
  } },
  answer: { ...base, chat: { ...ready, topic: "Redis", answer: ANSWERS.english } },
  "long answer": { ...base, chat: { ...ready, topic: "Redis", answer: Array(5).fill(ANSWERS.english).join("\n\n") } },
  "error: key": failed("key"),
  "error: credits": failed("credits"),
  "error: busy": failed("busy"),
  "error: offline": failed("offline"),
  "error: rejected": failed("rejected"),
  "chat unmatched": { ...base, chat: { ...ready, match: "unmatched" } },
  "chat disconnected": { ...base, agent: "off", chat: { ...ready, match: "disconnected" } },
  "topics off": { ...base, chat: { ...ready, finding: "off" } },
  "topics offline": { ...base, chat: { ...ready, finding: "offline" } },
  "topics checking": { ...base, chat: { ...ready, finding: "checking" } },
  "no labels": { ...base, chat: { ...ready, finding: "none", chats: [{ ...ready.chats[0]!, labels: [] }, ready.chats[1]!] } },
  restricted: { ...base, agent: "off", chat: { status: "restricted" } },
  loading: { ...base, chat: { status: "loading" } },
  empty: { ...base, agent: "off", chat: { status: "empty" } },
  failed: { ...base, chat: { status: "failed" } },
  "no folder": { ...base, chat: undefined },
  "welcome, no key": { ...base, agent: "off", chat: undefined, hasKey: false },
  "connected, no key": { ...base, chat: undefined, hasKey: false },
  lesson: { ...base, lesson },
  listening: { ...base, chat: undefined, lesson, activity: "listening" },
  transcribing: { ...base, chat: undefined, lesson, activity: "transcribing" },
  thinking: { ...base, chat: undefined, lesson, activity: "thinking" },
  "lesson answered, no key": { ...base, chat: undefined, lesson: answered, hasKey: false },
  "lesson answered": { ...base, chat: undefined, lesson: answered, waiting: 2, progress: [{ title: "N+1 queries", status: "understood" }] },
  "lesson sandbox open": { ...base, chat: undefined, lesson: practising, progress: [{ title: "N+1 queries", status: "understood" }] },
  "lesson fixed": { ...base, chat: undefined, lesson: fixed, waiting: 2, progress: [{ title: "N+1 queries", status: "practised" }] },
  "lesson swallowed error": { ...base, chat: undefined, lesson: swallowed },
  "lesson, key rejected": { ...base, chat: undefined, lesson: answered, notice: "Sarvam did not accept the key. Add a new one.", noticeAboutKey: true },
  "lesson, no key": { ...base, chat: undefined, lesson, hasKey: false, notice: "Answering by voice needs a Sarvam key. You can type for now.", noticeAboutKey: true },
  "lesson preparing": { ...base, chat: undefined, lesson: { ...lesson, preparing: true, question: "Looking at the code, then I'll ask you something…", turns: [] } },
  "recall due": { ...base, chat: undefined, recall, progress },
  "recall due, no key": { ...base, agent: "off", chat: undefined, hasKey: false, recall, progress },
  "recall due beside topics": { ...base, recall, progress },
  "recall question": { ...base, chat: undefined, lesson: recalling, progress },
  "recall answered": { ...base, chat: undefined, lesson: { ...recalling, answered: true, turns: [{ who: "you", text: "20" }, { who: "halo", text: "Exactly right. await pauses the loop on every city, so the requests run one after another." }] }, progress },
  "lesson in Hindi": { ...base, chat: undefined, lesson: inHindi, waiting: 2, notice: "बोलकर जवाब देने के लिए Sarvam key चाहिए। तब तक type कर सकते हो।", noticeAboutKey: true },
  "lesson live": { ...base, chat: undefined, lesson: live },
  "lesson written": { ...base, chat: undefined, lesson: written, progress: [{ title: "Stale cache", status: "met" }] },
};
