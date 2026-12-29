/** The whole contract between the extension host and the panel. */

export type Language = "hinglish" | "hindi" | "english";
export type Verdict = "correct" | "partial" | "incorrect" | "unsure" | "ungraded";
/** In the order a learner reaches them. */
export const CONCEPT_STEPS = ["met", "understood", "practised"] as const;
export type ConceptStatus = (typeof CONCEPT_STEPS)[number];

/** Why a request to Sarvam failed. */
export type SarvamFailure = "key" | "credits" | "busy" | "offline" | "rejected";

/** A new key or more credits fixes these. Trying again does not. */
export const isKeyProblem = (failure: SarvamFailure) => failure === "key" || failure === "credits";

/** Saaras accepts 30 seconds; stop a little early. */
export const RECORDING_LIMIT_SECONDS = 28;

export type Picture =
  | { kind: "race" }
  /** Calls that run once, and calls that run again for every item. `originalRows` is set once the learner has fixed it. */
  | { kind: "calls"; rows: CallRow[]; originalRows?: CallRow[]; simulatedQueryMs?: number; unit: string; items: string; sampleSize: number }
  /** What a string turns into when someone types something hostile. */
  | { kind: "query"; caption: string; before: string; injected: string; after: string }
  | ({ kind: "path" } & ErrorPath);

/** Where an error goes. `next` is the code that runs as if nothing failed, when there is some. */
export interface ErrorPath {
  fails: CodeLine;
  lost: CodeLine;
  next?: CodeLine;
}

export interface CodeLine {
  line: number;
  code: string;
}

export interface CallRow {
  line: number;
  label: string;
  repeats: boolean;
}

export interface Turn {
  who: "you" | "halo";
  text: string;
  /** Set when the learner spoke instead of typing. */
  seconds?: number;
}

export type ChallengeStatus = "ready" | "open" | "fixed" | "still-there" | "removed" | "syntax";

export interface LessonView {
  id: string;
  /** The learner asked for this lesson, so it may take the place of what they are reading. */
  asked: boolean;
  title: string;
  /** How far the learner has got with this concept. Missing until they have met it. */
  status?: ConceptStatus;
  file: string;
  line: number;
  /** A model wrote this lesson, so it can be wrong. */
  written: boolean;
  /** A model wrote the question of a problem Halo found itself, so it can be wrong. */
  live?: boolean;
  /** Set for a recall question: Halo's own example, shown in the panel because there is no file to open. */
  sample?: string;
  question: string;
  /** Halo is still writing the question. `question` says so, and there is nothing to answer yet. */
  preparing?: boolean;
  turns: Turn[];
  answered: boolean;
  /** Present only once the learner has answered: it gives the answer away. */
  picture?: Picture;
  challenge?: {
    title: string;
    body: string;
    goal: string;
    status: ChallengeStatus;
    message?: string;
    /** Goes up each time a fix is checked, so the same result twice can still be announced twice. */
    checks: number;
  };
}

/** "opening" is before the microphone sends sound: what is said then would be lost. */
export type Activity = "idle" | "opening" | "listening" | "transcribing" | "thinking";

/** The connected coding agent. "reading" means Halo is working out what it did. */
export type AgentStatus = "off" | "ready" | "working" | "reading";

export interface ViewState {
  chat?: ChatView;
  agent: AgentStatus;
  language: Language;
  /** Whether Halo can reach Sarvam, with the learner's key or through free access. */
  hasKey: boolean;
  /** Halo's shared access: on offer, or in use. Left out when they have their own key, or there is none to share. */
  freeAccess?: "offered" | "on";
  /**
   * Whether Halo can record on this platform. The host always sets it; only fixtures leave it out.
   * True does not promise an installed recorder: pressing the mic can still give a notice.
   */
  recordingSupported?: boolean;
  speakReplies: boolean;
  activity: Activity;
  waiting: number;
  notice?: string;
  /** A key would solve what the notice says, so offer to add or replace it. */
  noticeAboutKey?: boolean;
  lesson?: LessonView;
  /** A concept learned some days ago that is ready for a recall question. Only while no lesson is open. */
  recall?: { title: string };
  topicRecall?: { title: string; language: Language; quiz: QuizView };
  progress: { title: string; status: ConceptStatus }[];
}

/** One stretch of Halo's voice. A long text comes as several clips. */
export interface Clip {
  /** Left out when the clip that was promised could not be made. */
  audio?: string;
  /** Which reading of a topic it belongs to. A lesson's voice has none. The panel sends it back, so both sides can ignore what is out of date. */
  voice?: number;
  /** Its place in that reading. After the first, a clip waits for the one before it. Any other clip replaces what is playing. */
  part?: number;
  /** Another clip follows. The panel reports `clipPlaying`, and only then is that one paid for. */
  more?: boolean;
}

export type ToView =
  | { type: "state"; state: ViewState }
  | { type: "level"; level: number }
  | ({ type: "play" } & Clip)
  | { type: "stop" };

export type FromView =
  | { type: "ready" }
  | { type: "refreshChats" }
  | { type: "selectChat"; id: string }
  | { type: "explainTopic"; id: string; topic: string }
  | ({ id: string; topic: string } & (
      | { type: "askTopic"; text: string }
      | { type: "quizTopic" }
      | { type: "hearTopic"; index: number }
      | { type: "stopTopic" }
      /** Start asking aloud, or stop and send what was said. */
      | { type: "micTopic" }
    ))
  | { type: "pickQuiz"; quizId: string; index: number }
  | { type: "answer"; text: string }
  | { type: "mic" }
  | { type: "hear" }
  /** A clip with `more` after it has started, so it is time to fetch the next. */
  | { type: "clipPlaying"; voice: number; part: number }
  /** The learner stopped the voice, or it could not be played. Nothing more should be fetched for it. */
  | { type: "voiceStopped"; voice: number }
  /** Show the lesson's line in the editor. */
  | { type: "code" }
  | { type: "sandbox" }
  /** Leave this lesson. The id stops a double click from also finishing the lesson that follows. */
  | { type: "next"; id: string }
  /** Ask the recall question on offer. */
  | { type: "recall" }
  | { type: "reveal" }
  | { type: "language"; language: Language }
  | { type: "speakReplies"; on: boolean }
  /** Reach Sarvam, or do it another way. The host offers free access first when there is some. */
  | { type: "addKey" }
  | { type: "openFolder" }
  /** Turn Dynamic Topics on. The host asks for consent. */
  | { type: "enableTopics" }
  /** Connect Claude Code. The host checks trust and asks for consent. */
  | { type: "connect" }
  /** Connect Codex, with the same checks. */
  | { type: "connectCodex" }
  | { type: "example" }
  /** Open the last-item race, the second bundled example. */
  | { type: "raceExample" };

/** The one place the cost of a loop is worked out. */
export function totalCalls(rows: readonly { repeats: boolean }[], items: number): number {
  return rows.reduce((sum, row) => sum + (row.repeats ? items : 1), 0);
}

export type ChatSource = "claude" | "codex";
export interface ChatSummary {
  id: string;
  source: ChatSource;
  modified: number;
  labels: string[];
}
/**
 * Why Halo shows this chat. The last two are guesses made while a chat is open that Halo could not find:
 * `unmatched` has no saved chat with that title or session, `disconnected` is a Claude chat without the connection.
 * `last` is the chat that was open before the learner moved to something else, such as a code file.
 */
export type ChatMatch = "terminal" | "title" | "last" | "recent" | "chosen" | "unmatched" | "disconnected";
/**
 * Where the selected chat's labels came from. Only `ai` read the chat; everything else is the built-in keyword list,
 * and says why: still asking, topics turned off, no key, the model named nothing, nothing left to send after
 * filtering, or how the request failed.
 */
export type TopicFinding = "ai" | "checking" | "off" | "no-key" | "none" | "filtered" | SarvamFailure;
/**
 * What Halo is doing while a lesson is prepared. `reading` is a first draft written from the chat, `writing` one without it.
 * `rewriting` means the draft before it was not good enough. English lessons are never `translating`.
 */
export type TopicStage = "reading" | "writing" | "checking" | "rewriting" | "translating";
/** How much of a chat may go to Sarvam at once. The learner agrees to this number, so a change asks them again. */
export const EXCERPT_LIMIT = 3000;

type StudyRequest = "quiz" | "question";

export interface Quiz { question: string; options: string[]; correct: number; reason: string }

export interface QuizView extends Quiz {
  /** Identifies this showing of the quiz, including across panel redraws. */
  quizId: string;
  picked?: { index: number; right: boolean };
}

export interface TopicStudyView {
  replies: { question: string; answer: string }[];
  quiz?: QuizView;
  pending?: StudyRequest;
  /** What the microphone is doing, while the learner asks aloud. */
  mic?: Extract<Activity, "opening" | "listening" | "transcribing">;
  /** The spoken question, until it is answered. */
  heard?: string;
  loadingVoice?: number;
  /** A microphone problem comes in words, because what helps depends on this computer. */
  problem?: { kind: StudyRequest | "voice"; reason: SarvamFailure } | { kind: "mic"; text: string };
}
export type ChatView =
  | { status: "restricted" | "loading" | "empty" | "failed" }
  | {
      status: "ready";
      chats: ChatSummary[];
      selected: string;
      match: ChatMatch;
      /** The host always sets it; only fixtures leave it out. */
      finding?: TopicFinding;
      /** Labels of the selected chat that its newest messages brought, until the learner opens one of them. */
      fresh?: string[];
      study?: TopicStudyView;
      topic?: string;
      /** Only while the topic has no answer or error yet. */
      stage?: TopicStage;
      answer?: string;
      error?: SarvamFailure;
    };
