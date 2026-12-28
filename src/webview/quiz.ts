import type { FromView, QuizView } from "../shared/view";
import { h, haloSays } from "./dom";
import type { Strings } from "./strings";

type Pick = Extract<FromView, { type: "pickQuiz" }>;

export function createQuiz(prefix: "chat" | "recall", send: (pick: Pick) => void, say: (text: string) => void) {
  let pending: string | undefined;

  return (quiz: QuizView, topics: Strings["topics"]): HTMLElement[] => {
    const { quizId, question, options, correct, reason, picked } = quiz;
    const buttons = options.map((option, index) =>
      h("button", {
        type: "button", class: "secondary", "data-focus": `${prefix}-option-${index}`,
        "aria-pressed": String(picked?.index === index), "aria-disabled": String(!!picked),
        onclick: () => {
          if (picked || pending === quizId) return;
          pending = quizId;
          send({ type: "pickQuiz", quizId, index });
        },
      }, option),
    );
    const elements = [haloSays(h("b", {}, question)), ...buttons];
    if (picked) {
      const text = `${picked.right ? topics.correct : `${topics.incorrect} “${options[correct]}”.`} ${reason}`;
      const verdict = haloSays(h("p", {}, text));
      elements.push(verdict);
      if (pending === quizId) {
        pending = undefined;
        say(text);
        queueMicrotask(() => verdict.scrollIntoView({ block: "nearest" }));
      }
    }
    return elements;
  };
}
