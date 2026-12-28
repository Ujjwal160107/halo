import { isKeyProblem, type ChatView, type TopicStudyView } from "../shared/view";
import { h, haloSays, learnerSays } from "./dom";
import type { TopicControl } from "./focus";
import { createMic } from "./mic";
import type { Strings } from "./strings";
import { studyProblem, type TopicAction } from "./topic-state";

type Target = { id: string; topic: string };
type Send = (action: TopicAction) => void;
/** Tells a screen reader how the quiz went. What the host sends is announced with the rest of the state. */
type Say = (text: string) => void;

/** The quiz and the question box under an explanation. Each explanation gets new ones, so nothing carries over. */
export function createStudyControls(send: Send, say: Say) {
  const element = h("div", { class: "topic-study", hidden: true });
  let shown = "";
  let study: ReturnType<typeof createStudy> | undefined;

  function update(chat: ChatView | undefined, strings: Strings, canSpeak: boolean): void {
    if (chat?.status !== "ready" || !chat.topic || !chat.answer) {
      element.hidden = true;
      element.replaceChildren();
      study = undefined;
      return;
    }
    const target = { id: chat.selected, topic: chat.topic };
    const explanation = JSON.stringify([target, chat.answer]);
    if (!study || shown !== explanation) {
      study = createStudy(target, send, say);
      element.replaceChildren(...study.elements);
      shown = explanation;
    }
    element.hidden = false;
    study.update(chat.study ?? { replies: [] }, strings, canSpeak);
  }

  return { element, update, stopRecording: () => study?.stopRecording(), showLevel: (level: number) => study?.showLevel(level) };
}

function createStudy(target: Target, send: Send, say: Say) {
  const discussion = h("div");
  const quiz = h("div");
  const notice = h("div");
  const prompt = h("label", { for: "topic-question", class: "label" });
  const field = h("input", { id: "topic-question", maxlength: 600, autocomplete: "off", "data-focus": "chat-question", oninput: showMic }) as HTMLInputElement;
  const submit = h("button", { type: "submit", class: "secondary", "data-focus": "chat-send" });
  const mic = createMic("chat-mic", () => send({ type: "micTopic", ...target }), false, (strings) => strings.topics.askAloud);
  const form = h("form", { class: "topic-form", onsubmit: ask }, prompt, mic.button, mic.panel, field, submit);
  let study: TopicStudyView = { replies: [] };
  let drawn = "";
  let canSpeak = false;
  /** The option they picked, and the question they last sent. The host knows neither. */
  let picked: number | undefined;
  let sent = "";

  /** The microphone never stays on out of sight. */
  function stopRecording(): void {
    // Not during a redraw: the answer is another one.
    if (study.mic === "opening" || study.mic === "listening") queueMicrotask(() => send({ type: "stopTopic", ...target }));
  }

  function ask(event: Event): void {
    event.preventDefault();
    if (study.pending || !field.value.trim()) return;
    sent = field.value;
    field.focus();
    send({ type: "askTopic", ...target, text: sent });
  }

  /** Only while there is a use for it: not beside a question they are typing. */
  function showMic(): void {
    mic.button.hidden = !study.mic && (!canSpeak || !!field.value);
  }

  function update(next: TopicStudyView, strings: Strings, speakable: boolean): void {
    const key = JSON.stringify([next, strings, speakable]);
    if (key === drawn) return;
    drawn = key;
    const replied = next.replies.length > study.replies.length;
    const failed = !!next.problem && !study.problem;
    const newQuiz = !!next.quiz && !study.quiz;
    study = next;
    canSpeak = speakable;

    discussion.replaceChildren(...renderDiscussion(strings));
    quiz.replaceChildren(...renderQuiz(strings));
    renderNotice(strings);
    prompt.textContent = strings.topics.ask;
    field.setAttribute("aria-label", strings.topics.ask);
    submit.textContent = strings.send;
    submit.setAttribute("aria-disabled", String(!!study.pending));
    // Not when they have already started on the next question.
    if (replied && field.value === sent) field.value = "";
    // They need not say it again.
    if (failed && next.heard && !field.value) field.value = next.heard;
    form.dataset.activity = study.mic ?? "idle";
    mic.update(study.mic ?? "idle", strings, !!study.pending);
    showMic();
    if (replied || newQuiz) {
      requestAnimationFrame(() => (replied ? discussion.lastElementChild : quiz)?.scrollIntoView({ block: "nearest" }));
    }
  }

  const button = (name: TopicControl, text: string, onclick: () => void) =>
    h("button", { type: "button", class: "secondary", "data-focus": `chat-${name}`, onclick }, text);

  function renderDiscussion(strings: Strings): HTMLElement[] {
    const { listen, preparing } = strings.topics;
    const hear = (index: number) => {
      if (study.loadingVoice === index) return button(`hear-${index}`, `${preparing} ${strings.hush}`, () => send({ type: "stopTopic", ...target }));
      const start = button(`hear-${index}`, listen, () => !study.mic && send({ type: "hearTopic", ...target, index }));
      start.setAttribute("aria-disabled", String(!!study.mic));
      return start;
    };
    const replies = study.replies.flatMap(({ question, answer }, i) => [
      learnerSays(strings.you, question),
      haloSays(h("p", { class: "topic-answer" }, answer)),
      hear(i + 1),
    ]);
    return [hear(0), ...replies, ...(study.pending && study.heard ? [learnerSays(strings.you, study.heard)] : [])];
  }

  function renderQuiz({ topics }: Strings): HTMLElement[] {
    if (!study.quiz) {
      const busy = !!study.pending || !!study.mic;
      const start = button("quiz", topics.quiz, () => !busy && send({ type: "quizTopic", ...target }));
      start.setAttribute("aria-disabled", String(busy));
      return [start];
    }
    const { question, options, correct, reason } = study.quiz;
    const feedback = h("p");
    const verdict = haloSays(feedback);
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
        verdict.scrollIntoView({ block: "nearest" });
        say(feedback.textContent!);
      }),
    );
    if (picked !== undefined) pick(picked);
    return [haloSays(h("b", {}, question)), ...buttons, verdict];
  }

  function renderNotice(strings: Strings): void {
    const { problem, pending } = study;
    const text = problem ? studyProblem(problem, strings.topics) : pending ? strings.busy.thinking! : "";
    notice.replaceChildren(...(text ? [haloSays(h("p", { class: "label" }, text))] : []));
    if (problem && problem.kind !== "mic" && isKeyProblem(problem.reason)) notice.append(button("study-key", strings.replaceKey, () => send({ type: "addKey" })));
  }

  return { elements: [discussion, quiz, notice, form], update, stopRecording, showLevel: mic.showLevel };
}
