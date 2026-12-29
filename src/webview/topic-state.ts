import type { ChatSource, ChatSummary, ChatView as ChatState, FromView, SarvamFailure, TopicStage, TopicStudyView, ViewState } from "../shared/view";
import type { Strings } from "./strings";

export type { ChatSummary, ChatState };
export type TopicAction = Extract<FromView, { type: "hearTopic" | "micTopic" | "stopTopic" | "askTopic" | "quizTopic" | "pickQuiz" | "refreshChats" | "selectChat" | "explainTopic" | "addKey" | "enableTopics" | "connect" | "connectCodex" | "example" | "raceExample" }>;

type Ready = Extract<ChatState, { status: "ready" }>;

/** What the picker has to draw. Worked out once per update, so the drawing code never has to guess. */
export type Screen =
  | { kind: "restricted" | "loading" | "empty" | "failed" }
  | { kind: "topics"; chat: ChatSummary; chats: ChatSummary[]; match: Ready["match"]; finding: Ready["finding"]; fresh: string[]; request?: Request };

/** An explanation the learner asked for. */
export type Request = { topic: string } & ({ status: "waiting"; stage?: TopicStage } | { status: "answered"; answer: string } | { status: "failed"; error: SarvamFailure });

export function screenFor(state: ChatState): Screen {
  if (state.status !== "ready") return { kind: state.status };
  const { chats, match, finding, fresh = [] } = state;
  const chat = chats.find((c) => c.id === state.selected);
  // The host promised this chat. Say something went wrong instead of claiming there are no topics.
  return chat ? { kind: "topics", chat, chats, match, finding, fresh, request: requestIn(state) } : { kind: "failed" };
}

/** What the learner asked for, whichever screen shows it. */
export const requestOf = (state: ChatState | undefined) => (state?.status === "ready" ? requestIn(state) : undefined);

/** Tells requests apart. A new stage is still the same request. */
export const requestKey = (request: Request | undefined) => JSON.stringify({ ...request, stage: undefined });

const withoutStage = ({ chat, ...state }: ViewState) => JSON.stringify([state, { ...chat, stage: undefined }]);

/** The topic being prepared, when its stage is the only thing that moved. */
export function movedOn(before: ViewState | undefined, now: ViewState): Request | undefined {
  const request = requestOf(now.chat);
  const [old, stage] = [before, now].map((state) => state?.chat?.status === "ready" && state.chat.stage);
  return request?.status === "waiting" && before && old !== stage && withoutStage(before) === withoutStage(now) ? request : undefined;
}

function requestIn({ topic, stage, answer, error }: Ready): Request | undefined {
  if (!topic) return undefined;
  if (answer) return { topic, status: "answered", answer };
  return error ? { topic, status: "failed", error } : { topic, status: "waiting", stage };
}

/** Why the last question, quiz or clip did not work. */
export function studyProblem(problem: NonNullable<TopicStudyView["problem"]>, { errors, playbackError }: Strings["topics"]): string {
  if (problem.kind === "mic") return problem.text;
  const { kind, reason } = problem;
  return kind === "voice" && reason === "rejected" ? playbackError : errors[reason];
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
