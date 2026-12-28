import type { LessonView, ViewState } from "../shared/view";
import { h } from "./dom";
import { STRINGS, stringsFor } from "./strings";
import { requestKey, requestOf, studyProblem, type Request } from "./topic-state";

export type Challenge = NonNullable<LessonView["challenge"]>;

/** What the last check of the fix found, or how to get it checked. */
export const resultOf = ({ status, message }: Challenge, language: ViewState["language"]) =>
  message ?? (status === "open" ? STRINGS[language].saveToCheck : undefined);

/** What a screen reader should say about a new state. A redraw or a change of language is not news. */
export function newsIn(before: ViewState, now: ViewState): string {
  const recall = now.topicRecall;
  const old = before.topicRecall;
  const fresh = recall && (recall.quiz.quizId !== old?.quiz.quizId || recall.quiz.question !== old?.quiz.question);
  return [fresh && recall.quiz.question, ...topicNews(before, now), ...(now.lesson ? lessonNews(before, now) : agentNews(before, now))].filter(Boolean).join(" ");
}

function agentNews(before: ViewState, now: ViewState): (string | undefined)[] {
  return now.agent === before.agent ? [] : [STRINGS[now.language].agent[now.agent]];
}

function lessonNews(before: ViewState, now: ViewState): (string | undefined)[] {
  const [lesson, old] = [now.lesson!, before.lesson];
  // The learner waits while a question is written, so they are told that it is, and then what it asks.
  const written = (lesson.preparing || old?.preparing) && now.language === before.language && lesson.question !== old?.question;
  if (written) return [lesson.question];
  if (lesson.id !== old?.id) return [];
  const replies = lesson.turns.slice(old.turns.length).filter((turn) => turn.who === "halo").map((turn) => turn.text);
  const [challenge, then] = [lesson.challenge, old.challenge];
  const reworded = now.language === before.language && challenge?.message !== then?.message;
  const checked = challenge && (challenge.status !== then?.status || challenge.checks !== then.checks || reworded);
  return checked ? [...replies, resultOf(challenge, now.language)] : replies;
}

function topicNews(before: ViewState, now: ViewState): (string | undefined)[] {
  const request = requestOf(now.chat);
  if (!request) return [];
  // The stages on the way to an answer are only shown. Each one read out would talk over the learner.
  return requestKey(request) === requestKey(requestOf(before.chat)) ? studyNews(before, now) : [wordsFor(request, now)];
}

const studyIn = ({ chat }: ViewState) => (chat?.status === "ready" && chat.study) || { replies: [] };

/** The learner's own questions about a topic, and the quiz. */
function studyNews(before: ViewState, now: ViewState): (string | undefined)[] {
  const [study, old] = [studyIn(now), studyIn(before)];
  const { busy, listening, topics } = stringsFor(now);
  if (study.mic && study.mic !== old.mic) return [study.mic === "listening" ? listening : busy[study.mic]];
  if (study.pending && study.pending !== old.pending) return [busy.thinking];
  const { problem } = study;
  const failed = problem && JSON.stringify(problem) !== JSON.stringify(old.problem);
  return [
    ...study.replies.slice(old.replies.length).map(({ answer }) => answer),
    study.quiz?.question === old.quiz?.question ? undefined : study.quiz?.question,
    failed ? studyProblem(problem, topics) : undefined,
  ];
}

function wordsFor(request: Request, state: ViewState): string {
  const { topics } = stringsFor(state);
  switch (request.status) {
    case "waiting":
      return topics.explaining(request.topic);
    case "answered":
      return `${request.answer} ${topics.generated}`;
    case "failed":
      return topics.errors[request.error];
  }
}

/** One live region that is never redrawn, so each thing is said once. */
export function createAnnouncer() {
  const element = h("p", { class: "sr-only", role: "status" });
  let heard: ViewState | undefined;

  function say(text: string): void {
    // A new element each time, because the same words again would otherwise change nothing.
    if (text) element.replaceChildren(h("span", {}, text));
  }

  function update(state: ViewState): void {
    // Old words must not be found on the next screen. Removing them is not announced.
    if (state.lesson?.id !== heard?.lesson?.id) element.replaceChildren();
    if (heard) say(newsIn(heard, state));
    // A refresh takes the chats away and brings them back, so what follows is compared with the chats before it.
    heard = state.chat?.status === "loading" ? { ...state, chat: heard?.chat } : state;
  }

  return { element, say, update };
}
