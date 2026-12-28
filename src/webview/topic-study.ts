import type { ChatView, TopicStudyView } from "../shared/view";
import { h } from "./dom";
import type { Strings } from "./strings";
import type { TopicAction } from "./topic-state";

export function createStudyControls(send: (action: TopicAction) => void) {
  const discussion = h("div");
  const quiz = h("div");
  const notice = h("p", { class: "label", role: "status" });
  const prompt = h("label", { for: "topic-question", class: "label" });
  const field = h("input", { id: "topic-question", maxlength: 600, autocomplete: "off", "data-focus": "chat-question" }) as HTMLInputElement;
  const submit = h("button", { type: "submit", class: "secondary", "data-focus": "chat-send" });
  const form = h("form", { class: "topic-form" }, prompt, field, submit);
  const element = h("div", { class: "topic-study", hidden: true }, discussion, quiz, notice, form);
  let key = "";
  let previous = "";
  let answered: number | undefined;
  let sent = "";
  let count = 0;

  function update(chat: ChatView | undefined, strings: Strings) {
    if (chat?.status !== "ready" || !chat.topic || !chat.answer) {
      element.hidden = true;
      key = previous = field.value = sent = "";
      count = 0;
      answered = undefined;
      discussion.replaceChildren();
      quiz.replaceChildren();
      return;
    }
    const target = { id: chat.selected, topic: chat.topic };
    const identity = JSON.stringify([target, chat.answer]);
    if (key !== identity) {
      field.value = sent = "";
      count = 0;
      answered = undefined;
      key = identity;
    }
    const study: TopicStudyView = chat.study ?? { replies: [] };
    const { replies, pending, loadingVoice, failure, voiceFailure } = study;
    const t = strings.topics;
    const next = JSON.stringify([identity, study, t.ask]);
    if (next === previous) return;
    previous = next;
    element.hidden = false;
    const action = (name: string, text: string, onclick: () => void) =>
      h("button", { type: "button", class: "secondary", "data-focus": "chat-" + name, onclick }, text);
    const hear = (index: number) => loadingVoice === index
      ? action("hear-" + index, t.preparing + " " + strings.hush, () => send({ type: "stopTopic", ...target }))
      : action("hear-" + index, t.listen, () => send({ type: "hearTopic", ...target, index }));
    discussion.replaceChildren(hear(0), ...replies.flatMap(({ question, answer }, i) => [
      h("p", { class: "label" }, strings.you + " · " + question), h("p", { class: "topic-answer" }, answer), hear(i + 1),
    ]));
    const q = study.quiz;
    const newQuiz = q && !quiz.querySelector("b");
    if (!q) {
      const start = action("quiz", t.quiz, () => !pending && send({ type: "quizTopic", ...target }));
      start.setAttribute("aria-disabled", String(!!pending));
      quiz.replaceChildren(start);
    } else {
      const feedback = h("p", { role: "status" });
      const choose = (i: number) => {
        answered = i;
        feedback.textContent = (i === q.correct ? t.correct : t.incorrect + " “" + q.options[q.correct] + "”.") + " " + q.reason;
        buttons.forEach((b, n) => b.setAttribute("aria-pressed", String(n === i)));
      };
      const buttons = q.options.map((option, i) => action("option-" + i, option, () => choose(i)));
      quiz.replaceChildren(h("b", {}, q.question), ...buttons, feedback);
      if (answered !== undefined) choose(answered);
    }
    prompt.textContent = t.ask;
    field.setAttribute("aria-label", t.ask);
    submit.textContent = strings.send;
    submit.setAttribute("aria-disabled", String(!!pending));
    form.onsubmit = event => {
      event.preventDefault();
      if (pending || !field.value.trim()) return;
      sent = field.value;
      field.focus();
      send({ type: "askTopic", ...target, text: sent });
    };
    const replied = replies.length > count;
    if (replied && field.value === sent) field.value = "";
    count = replies.length;
    const error = failure ?? voiceFailure;
    notice.textContent = pending ? strings.busy.thinking! : failure ? t.errors[failure] :
      voiceFailure ? (voiceFailure === "rejected" ? t.playbackError : t.errors[voiceFailure]) :
      replied ? replies.at(-1)!.answer : "";
    notice.className = replied && !error ? "sr-only" : "label";
    if (error === "key") notice.append(action("study-key", strings.replaceKey, () => send({ type: "addKey" })));
    if (replied || newQuiz) {
      requestAnimationFrame(() => (replied ? discussion.lastElementChild : quiz)?.scrollIntoView({ block: "nearest" }));
    }
  }
  return { element, update };
}
