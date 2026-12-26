import type { ConceptStatus, FromView, LessonView, ToView, Turn, ViewState } from "../shared/view";
import { h, icon } from "./dom";
import { renderPicture } from "./picture";
import { STRINGS } from "./strings";
import "./style.css";

declare function acquireVsCodeApi(): { postMessage(message: FromView): void };
const vscode = acquireVsCodeApi();
const send = (message: FromView) => () => vscode.postMessage(message);

const app = document.getElementById("app")!;
const mascotUrl = app.dataset.mascot!;
let state: ViewState;
let playing: HTMLAudioElement | undefined;

// The input lives outside the redrawn area so typing is never interrupted.
const top = h("header");
const main = h("main");
const notice = h("p", { class: "notice", role: "status" });
const input = h("input", { type: "text", autocomplete: "off", maxlength: 1000 }) as HTMLInputElement;
const submit = h("button", { type: "submit", class: "send" }, icon("send"));
const mic = h("button", { type: "button", class: "mic", onclick: send({ type: "mic" }) });
const meter = h("div", { class: "meter", "aria-hidden": true }, ...Array.from({ length: 18 }, () => h("i")));
const doing = h("span", { class: "doing", role: "status" });
const dock = h("form", { class: "dock" }, mic, meter, doing, input, submit);
dock.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!input.value.trim() || state.activity !== "idle") return;
  vscode.postMessage({ type: "answer", text: input.value });
  input.value = "";
});
app.append(top, main, notice, dock);

window.addEventListener("message", ({ data }: MessageEvent<ToView>) => {
  if (data.type === "state") {
    const before = state;
    state = data.state;
    render(before);
  } else if (data.type === "level") showLevel(data.level);
  else if (data.type === "play") play(data.audio);
  else playing?.pause();
});

function play(audio: string): void {
  playing?.pause();
  playing = new Audio(`data:audio/wav;base64,${audio}`);
  // Refused when the learner has not touched the panel yet; the text is on screen anyway.
  void playing.play().catch(() => undefined);
}

function showLevel(level: number): void {
  const bars = [...meter.children] as HTMLElement[];
  for (let i = 0; i < bars.length - 1; i++) bars[i]!.style.height = bars[i + 1]!.style.height;
  bars.at(-1)!.style.height = `${Math.round(12 + level * 88)}%`;
}

function render(before: ViewState | undefined): void {
  const strings = STRINGS[state.language];
  const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
  document.documentElement.lang = state.language === "english" ? "en" : "hi-Latn";

  top.replaceChildren(...renderTop());
  main.replaceChildren(...(state.lesson ? renderLesson(state.lesson) : renderEmpty()));
  if (focused) document.querySelector<HTMLElement>(`[data-focus="${focused}"]`)?.focus();
  notice.textContent = state.notice ?? "";

  const listening = state.activity === "listening";
  const busy = !listening && state.activity !== "idle";
  dock.hidden = !state.lesson;
  dock.dataset.activity = state.activity;
  if (listening && before?.activity !== "listening") for (const bar of meter.children) (bar as HTMLElement).style.height = "12%";
  mic.replaceChildren(icon(listening ? "stop" : "mic"));
  mic.setAttribute("aria-label", listening ? strings.stop : strings.speak);
  mic.title = listening ? strings.stop : strings.speak;
  mic.toggleAttribute("disabled", busy);
  doing.textContent = listening ? strings.listening : (strings.busy[state.activity] ?? "");
  input.placeholder = state.lesson?.answered ? strings.askMore : strings.placeholder;
  input.setAttribute("aria-label", input.placeholder);
  submit.setAttribute("aria-label", strings.send);

  const lesson = state.lesson;
  if (lesson?.id !== before?.lesson?.id) {
    main.scrollTop = 0;
    input.value = "";
  } else if (lesson && lesson.turns.length > before!.lesson!.turns.length) {
    main.querySelector(".turn:last-child")?.scrollIntoView({ block: "nearest" });
  } else if (lesson?.challenge && lesson.challenge.status !== before!.lesson!.challenge?.status) {
    main.querySelector(".challenge")?.scrollIntoView({ block: "nearest" });
  }
}

function renderTop(): HTMLElement[] {
  const strings = STRINGS[state.language];
  const language = h("select", {
    "aria-label": "Language",
    "data-focus": "language",
    onchange: (event) => vscode.postMessage({ type: "language", language: (event.target as HTMLSelectElement).value as ViewState["language"] }),
  }) as HTMLSelectElement;
  for (const [value, name] of [["hinglish", "Hinglish"], ["english", "English"]]) {
    language.append(h("option", { value, selected: value === state.language }, name!));
  }
  const sound = h(
    "button",
    {
      class: "quiet",
      "aria-label": strings.sound,
      title: strings.sound,
      "aria-pressed": String(state.speakReplies),
      "data-focus": "sound",
      onclick: send({ type: "speakReplies", on: !state.speakReplies }),
    },
    icon(state.speakReplies ? "sound" : "muted"),
  );
  const key = h("button", { class: "link", title: strings.addKeyHint, "data-focus": "key", onclick: send({ type: "addKey" }) }, strings.addKey);
  return state.hasKey ? [language, sound] : [language, key];
}

const mascot = () => h("img", { class: "mascot", src: mascotUrl, alt: "" });

function renderEmpty(): HTMLElement[] {
  const strings = STRINGS[state.language];
  return [
    h(
      "div",
      { class: "empty" },
      mascot(),
      h("h1", { role: "status" }, strings.agent[state.agent] ?? strings.empty),
      h("p", { class: "label" }, state.agent === "off" ? strings.emptyHint : strings.connectedHint),
      h("button", { class: "primary", "data-focus": "example", onclick: send({ type: "example" }) }, strings.example),
      state.agent === "off" && h("button", { class: "secondary", "data-focus": "connect", onclick: send({ type: "connect" }) }, strings.connect),
    ),
    ...renderProgress(),
  ];
}

function renderProgress(): HTMLElement[] {
  if (state.progress.length === 0) return [];
  const strings = STRINGS[state.language];
  return [
    h(
      "section",
      { class: "progress" },
      h("h2", {}, strings.learned),
      h("ul", {}, ...state.progress.map((p) => h("li", {}, h("span", {}, p.title), h("span", { class: "label" }, strings.status[p.status])))),
    ),
  ];
}

function renderLesson(lesson: LessonView): HTMLElement[] {
  const strings = STRINGS[state.language];
  const parts = [
    h(
      "div",
      { class: "ask" },
      mascot(),
      h(
        "div",
        {},
        h("h1", {}, lesson.question),
        h(
          "p",
          { class: "where label" },
          `${lesson.file.split("/").at(-1)}, line ${lesson.line}`,
          state.hasKey && h("button", { class: "quiet", "aria-label": strings.hear, title: strings.hear, "data-focus": "hear", onclick: send({ type: "hear" }) }, icon("sound")),
        ),
        lesson.written && h("p", { class: "label" }, strings.written),
      ),
    ),
    h("div", { class: "turns", "aria-live": "polite" }, ...lesson.turns.map(renderTurn)),
  ];
  if (!lesson.answered) {
    if (state.activity === "idle") {
      parts.push(
        h(
          "div",
          { class: "choices" },
          h("button", { class: "secondary", "data-focus": "reveal", onclick: send({ type: "reveal" }) }, strings.reveal),
          h("button", { class: "link", "data-focus": "next", onclick: send({ type: "next" }) }, strings.skip),
        ),
      );
    }
    return parts;
  }
  if (lesson.picture) parts.push(renderPicture(lesson.picture, state.language, lesson.id));
  parts.push(lesson.challenge ? renderChallenge(lesson.challenge) : h("div", { class: "choices" }, nextButton("primary"), waitingNote()));
  parts.push(...renderSteps(lesson));
  return parts;
}

function renderTurn(turn: Turn): HTMLElement {
  const you = turn.who === "you";
  const time = turn.seconds === undefined ? "" : ` 0:${String(Math.round(turn.seconds)).padStart(2, "0")}`;
  return h("div", { class: `turn ${turn.who}` }, you && h("p", { class: "label" }, STRINGS[state.language].you + time), h("p", {}, turn.text));
}

const nextButton = (style: string) =>
  h("button", { class: style, "data-focus": "next", onclick: send({ type: "next" }) }, state.waiting > 0 ? STRINGS[state.language].next : STRINGS[state.language].finish);

const waitingNote = () => state.waiting > 0 && h("span", { class: "goal" }, STRINGS[state.language].waiting(state.waiting));

const STEPS: ConceptStatus[] = ["met", "understood", "practised"];

/** Where the learner has got to with this concept. The tick marks say it without colour. */
function renderSteps(lesson: LessonView): HTMLElement[] {
  const status = state.progress.find((p) => p.title === lesson.title)?.status;
  if (!status) return [];
  const strings = STRINGS[state.language];
  const reached = STEPS.indexOf(status);
  return [
    h(
      "section",
      { class: "steps" },
      h("p", { class: "label" }, lesson.title),
      h(
        "ol",
        { "aria-label": strings.steps },
        ...STEPS.map((step, i) =>
          h("li", { class: i <= reached && "reached", "aria-current": i === reached && "step" }, i <= reached && icon("check"), strings.status[step]),
        ),
      ),
    ),
  ];
}

function renderChallenge(challenge: NonNullable<LessonView["challenge"]>): HTMLElement {
  const strings = STRINGS[state.language];
  const fixed = challenge.status === "fixed";
  const started = challenge.status !== "ready";
  return h(
    "section",
    { class: "challenge" },
    h("h2", {}, fixed ? challenge.message! : challenge.title),
    !fixed && h("p", { class: "label", role: "status" }, challenge.message ?? challenge.body),
    h(
      "div",
      { class: "choices" },
      fixed
        ? nextButton("primary")
        : h("button", { class: "primary", "data-focus": "sandbox", onclick: send({ type: "sandbox" }) }, icon("flask"), started ? strings.openAgain : strings.sandbox),
      !fixed && h("span", { class: "goal" }, challenge.goal),
      fixed ? waitingNote() : nextButton("link"),
    ),
  );
}

vscode.postMessage({ type: "ready" });
