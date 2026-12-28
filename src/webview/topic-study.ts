import { isKeyProblem, type ChatView, type TopicStudyView } from "../shared/view";
import { h, haloSays, learnerSays } from "./dom";
import type { TopicControl } from "./focus";
import type { Strings } from "./strings";
import { studyProblem, type TopicAction } from "./topic-state";

type Target = { id: string; topic: string };
type Send = (action: TopicAction) => void;
/** Tells a screen reader how the quiz went. What the host sends is announced with the rest of the state. */
type Say = (text: string) => void;

/** The quiz and the question box under an explanation. Each explanation gets new ones, so nothing carries over. */
export function createStudyControls(mascotUrl: string, send: Send, say: Say) {
  const element = h("div", { class: "topic-study", hidden: true });
  let shown = "";
  let study: ReturnType<typeof createStudy> | undefined;

  function update(chat: ChatView | undefined, strings: Strings): void {
    if (chat?.status !== "ready" || !chat.topic || !chat.answer) {
      element.hidden = true;
      element.replaceChildren();
      study = undefined;
      return;
    }
    const target = { id: chat.selected, topic: chat.topic };
    const explanation = JSON.stringify([target, chat.answer]);
    if (!study || shown !== explanation) {
      study = createStudy(mascotUrl, target, send, say);
      element.replaceChildren(...study.elements);
      shown = explanation;
    }
    element.hidden = false;
    study.update(chat.study ?? { replies: [] }, strings);
  }

  return { element, update };
}

function createStudy(mascotUrl: string, target: Target, send: Send, say: Say) {
  const discussion = h("div");
  const quiz = h("div");
  const notice = h("p", { class: "label" });
  const prompt = h("label", { for: "topic-question", class: "label" });
  const field = h("input", { id: "topic-question", maxlength: 600, autocomplete: "off", "data-focus": "chat-question" }) as HTMLInputElement;
  const submit = h("button", { type: "submit", class: "secondary", "data-focus": "chat-send" });
  const form = h("form", { class: "topic-form", onsubmit: ask }, prompt, field, submit);
  let study: TopicStudyView = { replies: [] };
  let drawn = "";
  /** The option they picked, and the question they last sent. The host knows neither. */
  let picked: number | undefined;
  let sent = "";

  function ask(event: Event): void {
    event.preventDefault();
    if (study.pending || !field.value.trim()) return;
    sent = field.value;
    field.focus();
    send({ type: "askTopic", ...target, text: sent });
  }

  function update(next: TopicStudyView, strings: Strings): void {
    const key = JSON.stringify([next, strings]);
    if (key === drawn) return;
    drawn = key;
    const replied = next.replies.length > study.replies.length;
    const newQuiz = !!next.quiz && !study.quiz;
    study = next;

    discussion.replaceChildren(...renderDiscussion(strings));
    quiz.replaceChildren(...renderQuiz(strings));
    renderNotice(strings);
    prompt.textContent = strings.topics.ask;
    field.setAttribute("aria-label", strings.topics.ask);
    submit.textContent = strings.send;
    submit.setAttribute("aria-disabled", String(!!study.pending));
    // Not when they have already started on the next question.
    if (replied && field.value === sent) field.value = "";
    if (replied || newQuiz) {
      requestAnimationFrame(() => (replied ? discussion.lastElementChild : quiz)?.scrollIntoView({ block: "nearest" }));
    }
  }

  const button = (name: TopicControl, text: string, onclick: () => void) =>
    h("button", { type: "button", class: "secondary", "data-focus": `chat-${name}`, onclick }, text);

  function renderDiscussion(strings: Strings): HTMLElement[] {
    const { listen, preparing } = strings.topics;
    const hear = (index: number) =>
      study.loadingVoice === index
        ? button(`hear-${index}`, `${preparing} ${strings.hush}`, () => send({ type: "stopTopic", ...target }))
        : button(`hear-${index}`, listen, () => send({ type: "hearTopic", ...target, index }));
    const replies = study.replies.flatMap(({ question, answer }, i) => [
      learnerSays(strings.you, question),
      haloSays(mascotUrl, h("p", { class: "topic-answer" }, answer)),
      hear(i + 1),
    ]);
    return [hear(0), ...replies];
  }

  function renderQuiz({ topics }: Strings): HTMLElement[] {
    if (!study.quiz) {
      const start = button("quiz", topics.quiz, () => !study.pending && send({ type: "quizTopic", ...target }));
      start.setAttribute("aria-disabled", String(!!study.pending));
      return [start];
    }
    const { question, options, correct, reason } = study.quiz;
    const feedback = h("p");
    const verdict = haloSays(mascotUrl, feedback);
    verdict.hidden = true;
    const pick = (choice: number) => {
      picked = choice;
      feedback.textContent = `${choice === correct ? topics.correct : `${topics.incorrect} “${options[correct]}”.`} ${reason}`;
      verdict.hidden = false;
      buttons.forEach((option, i) => option.setAttribute("aria-pressed", String(i === choice)));
    };
    const buttons = options.map((option, i) =>
      button(`option-${i}`, option, () => {
        pick(i);
        say(feedback.textContent!);
      }),
    );
    if (picked !== undefined) pick(picked);
    return [haloSays(mascotUrl, h("b", {}, question)), ...buttons, verdict];
  }

  function renderNotice(strings: Strings): void {
    const { problem, pending } = study;
    if (!problem) {
      notice.textContent = pending ? strings.busy.thinking! : "";
      return;
    }
    notice.textContent = studyProblem(problem, strings.topics);
    if (isKeyProblem(problem.reason)) {
      notice.append(" ", button("study-key", strings.replaceKey, () => send({ type: "addKey" })));
    }
  }

  return { elements: [discussion, quiz, notice, form], update };
}
