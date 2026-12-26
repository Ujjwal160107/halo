/** The whole contract between the extension host and the panel. */

export type Language = "hinglish" | "english";
export type Verdict = "correct" | "partial" | "incorrect" | "unsure" | "ungraded";
export type ConceptStatus = "met" | "understood" | "practised";

export type Picture =
  /** Calls that run once, and calls that run again for every item. */
  | { kind: "calls"; rows: CallRow[]; unit: string; items: string; sampleSize: number }
  /** What a string turns into when someone types something hostile. */
  | { kind: "query"; caption: string; before: string; injected: string; after: string };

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
  title: string;
  file: string;
  line: number;
  /** A model wrote this lesson, so it can be wrong. */
  written: boolean;
  question: string;
  turns: Turn[];
  answered: boolean;
  /** Present only once the learner has answered: it gives the answer away. */
  picture?: Picture;
  challenge?: { title: string; body: string; goal: string; status: ChallengeStatus; message?: string };
}

export type Activity = "idle" | "listening" | "transcribing" | "thinking";

/** The connected coding agent. "reading" means Halo is working out what it did. */
export type AgentStatus = "off" | "ready" | "working" | "reading";

export interface ViewState {
  agent: AgentStatus;
  language: Language;
  hasKey: boolean;
  speakReplies: boolean;
  activity: Activity;
  waiting: number;
  notice?: string;
  lesson?: LessonView;
  progress: { title: string; status: ConceptStatus }[];
}

export type ToView =
  | { type: "state"; state: ViewState }
  | { type: "level"; level: number }
  | { type: "play"; audio: string }
  | { type: "stop" };

export type FromView =
  | { type: "ready" }
  | { type: "answer"; text: string }
  | { type: "mic" }
  | { type: "hear" }
  | { type: "sandbox" }
  | { type: "next" }
  | { type: "reveal" }
  | { type: "language"; language: Language }
  | { type: "speakReplies"; on: boolean }
  | { type: "addKey" }
  | { type: "connect" }
  | { type: "example" };

/** The one place the cost of a loop is worked out. */
export function totalCalls(rows: readonly { repeats: boolean }[], items: number): number {
  return rows.reduce((sum, row) => sum + (row.repeats ? items : 1), 0);
}
