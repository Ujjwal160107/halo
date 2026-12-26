/*
 * What the chat topic picker knows, with no DOM: the data it is given and what that means on screen.
 * The types are local until `ViewState.chat` and the three topic actions land in shared/view.ts.
 */

export type ChatSource = "codex" | "claude";

export interface ChatSummary {
  id: string;
  source: ChatSource;
  /** Unix milliseconds. */
  modified: number;
  labels: string[];
}

export type ChatState =
  | { status: "restricted" | "loading" | "empty" | "failed" }
  | {
      status: "ready";
      selected: string;
      match: "title" | "recent" | "chosen";
      chats: ChatSummary[];
      /** Without `answer` or `error`, the explanation is still on its way. */
      topic?: string;
      answer?: string;
      /** A failure code such as "offline". Unknown codes get a general message. */
      error?: string;
    };

export type TopicAction =
  | { type: "refreshChats" }
  | { type: "selectChat"; id: string }
  | { type: "explainTopic"; id: string; topic: string }
  | { type: "addKey" }
  | { type: "connect" }
  | { type: "example" };

type Ready = Extract<ChatState, { status: "ready" }>;

/** What the picker has to draw. Worked out once per update, so the drawing code never has to guess. */
export type Screen =
  | { kind: "restricted" | "loading" | "empty" | "failed" }
  | { kind: "topics"; chat: ChatSummary; chats: ChatSummary[]; match: Ready["match"]; request?: Request };

/** An explanation the learner asked for. */
export type Request = { topic: string } & ({ status: "waiting" } | { status: "answered"; answer: string } | { status: "failed"; error: string });

export function screenFor(state: ChatState): Screen {
  if (state.status !== "ready") return { kind: state.status };
  const { chats, match } = state;
  const chat = chats.find((c) => c.id === state.selected);
  // The host promised this chat. Say something went wrong instead of claiming there are no topics.
  return chat ? { kind: "topics", chat, chats, match, request: requestIn(state) } : { kind: "failed" };
}

function requestIn({ topic, answer, error }: Ready): Request | undefined {
  if (!topic) return undefined;
  if (answer) return { topic, status: "answered", answer };
  return error ? { topic, status: "failed", error } : { topic, status: "waiting" };
}

export const SOURCES: Record<ChatSource, string> = { codex: "Codex", claude: "Claude Code" };

/** A clock time today, a date and time before that. Never relative, because the panel can sit open for hours. */
export function chatTime(modified: number, now = Date.now()): string {
  const date = new Date(modified);
  const today = date.toDateString() === new Date(now).toDateString();
  return new Intl.DateTimeFormat("en-IN", {
    ...(today ? {} : { day: "numeric", month: "short" }),
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/** Two topics and a time are enough to tell similar chats apart. */
export function chatName(chat: ChatSummary, now?: number): string {
  return [SOURCES[chat.source], chat.labels.slice(0, 2).join(", "), chatTime(chat.modified, now)].filter(Boolean).join(" · ");
}
