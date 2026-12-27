import { CONCEPT_STEPS, type FromView, type LessonView, type ToView, type Turn, type ViewState } from "../shared/view";
import { clockTime, h, icon, iconButton, mascot, speech } from "./dom";
import { renderPicture } from "./picture";
import { keyNote } from "./key-note";
import { LANGUAGES, STRINGS } from "./strings";
import { createTopicList } from "./topic-list";
import { createVoiceBar } from "./voice-bar";
import "./style.css";

declare function acquireVsCodeApi(): { postMessage(message: FromView): void };
const vscode = acquireVsCodeApi();
const send = (message: FromView) => () => vscode.postMessage(message);

const app = document.getElementById("app")!;
const mascotUrl = app.dataset.mascot!;
let state: ViewState;

const top = h("header");
const main = h("main");
const noticeText = h("p", { role: "status" });
const noticeKey = h("button", { class: "link", "data-focus": "notice-key", onclick: send({ type: "addKey" }) });
const notice = h("div", { class: "notice" }, noticeText, noticeKey);
const voice = createVoiceBar((message) => vscode.postMessage(message), keepReplyInView);
const topics = createTopicList(mascotUrl, message => vscode.postMessage(message));
app.append(top, topics.element, main, notice, ...voice.elements);

window.addEventListener("message", ({ data }: MessageEvent<ToView>) => {
  if (data.type === "state") {
    const before = state;
    state = data.state;
    render(before);
  } else if (data.type === "level") voice.showLevel(data.level);
  else if (data.type === "play") voice.play(data.audio);
  else voice.stop();
});

/** Makes a change that may shrink the lesson. A reply that was in view stays in view. */
function keepReplyInView(change: () => void): void {
  const reply = main.querySelector(".turn:last-child");
  const hidden = () => (reply ? reply.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom : 0);
  const wasVisible = !!reply && hidden() <= 1 && reply.getBoundingClientRect().bottom > main.getBoundingClientRect().top;
  change();
  // Only what the change covered. A learner who scrolled past the reply stays where they are.
  if (wasVisible) main.scrollTop += Math.max(0, hidden());
}

function render(before: ViewState | undefined): void {
  const focused = (document.activeElement as HTMLElement | null)?.dataset.focus;
  document.documentElement.lang = LANGUAGES[state.language].tag;

  top.replaceChildren(...renderTop());
  main.replaceChildren(...(state.lesson ? renderLesson(state.lesson) : renderEmpty()));
  if (focused) document.querySelector<HTMLElement>(`[data-focus="${focused}"]`)?.focus();
  renderNotice();
  // There is nothing to answer yet.
  voice.update(state.lesson?.preparing ? { ...state, lesson: undefined } : state);
  topics.update({ ...state, lessonOpen: !!state.lesson, extra: state.lesson ? [] : renderLearned() });
  // The lesson replaces the button that started it.
  if (state.lesson && (focused === "recall" || focused === "example" || focused === "chat-example")) voice.focus();
  // The field was hidden while Halo wrote the question.
  if (before?.lesson?.preparing && state.lesson && !state.lesson.preparing && document.hasFocus() && document.activeElement === document.body) voice.focus();
  if (focused === "key" || focused === "notice-key" || focused === "follow-up-key") keepPlaceAfterKey(focused);

  const lesson = state.lesson;
  if (lesson?.id !== before?.lesson?.id) {
    main.scrollTop = 0;
  } else if (lesson && lesson.turns.length > before!.lesson!.turns.length) {
    main.querySelector(".turn:last-child")?.scrollIntoView({ block: "nearest" });
  } else if (lesson?.challenge && lesson.challenge.status !== before!.lesson!.challenge?.status) {
    main.querySelector(".challenge")?.scrollIntoView({ block: "nearest" });
  }
}

/** The button that asked for a key goes once there is one. */
function keepPlaceAfterKey(focused: string): void {
  const find = (name: string) => document.querySelector<HTMLElement>(`[data-focus="${name}"]`);
  if (find(focused)?.offsetParent) return;
  if (state.lesson) voice.focus();
  else find("sound")?.focus();
}

function renderNotice(): void {
  const strings = STRINGS[state.language];
  notice.hidden = !state.notice;
  // Setting the same words again would make a screen reader repeat them.
  if (noticeText.textContent !== (state.notice ?? "")) noticeText.textContent = state.notice ?? "";
  noticeKey.hidden = !state.noticeAboutKey;
  noticeKey.textContent = state.hasKey ? strings.replaceKey : strings.addKey;
}

function renderTop(): HTMLElement[] {
  const strings = STRINGS[state.language];
  const language = h("select", {
    "aria-label": "Language",
    "data-focus": "language",
    onchange: (event) => vscode.postMessage({ type: "language", language: (event.target as HTMLSelectElement).value as ViewState["language"] }),
  }) as HTMLSelectElement;
  for (const [value, { name }] of Object.entries(LANGUAGES)) {
    language.append(h("option", { value, selected: value === state.language }, name));
  }
  const sound = iconButton(state.speakReplies ? "sound" : "muted", strings.sound, send({ type: "speakReplies", on: !state.speakReplies }), {
    "aria-pressed": String(state.speakReplies),
    "data-focus": "sound",
  });
  const key = h("button", { class: "link", title: strings.keyGives, "data-focus": "key", onclick: send({ type: "addKey" }) }, strings.addKey);
  return state.hasKey ? [language, sound] : [language, key];
}

/** Without a local folder there is nothing to connect an agent to. The chat picker replaces this screen once there is one. */
function renderEmpty(): HTMLElement[] {
  const strings = STRINGS[state.language];
  return [
    h(
      "div",
      { class: "empty" },
      mascot(mascotUrl),
      h("h1", { role: "status" }, strings.agent[state.agent] ?? strings.empty),
      h("p", { class: "label" }, state.agent === "off" ? strings.emptyHint : strings.connectedHint),
      h("button", { class: "primary", "data-focus": "example", onclick: send({ type: "example" }) }, strings.example(state.hasKey)),
      !state.hasKey && keyNote(strings, state.agent),
    ),
    ...renderLearned(),
  ];
}

/** What the learner has met, led by anything ready to be recalled. */
const renderLearned = () => [...renderRecall(), ...renderProgress()];

function renderRecall(): HTMLElement[] {
  if (!state.recall) return [];
  const strings = STRINGS[state.language];
  return [
    h(
      "section",
      { class: "recall" },
      h("h2", {}, strings.recallOffer(state.recall.title)),
      h("div", { class: "choices" }, h("button", { class: "secondary", "data-focus": "recall", onclick: send({ type: "recall" }) }, strings.recallStart)),
    ),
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
  const parts: HTMLElement[] = [
    speech(
      mascotUrl,
      h("h1", { role: lesson.preparing && "status" }, lesson.question),
      h(
        "p",
        { class: "where label" },
        lesson.sample
          ? strings.recallSample
          : h("button", { class: "link", title: strings.showCode, "data-focus": "code", onclick: send({ type: "code" }) }, `${lesson.file.split("/").at(-1)}, line ${lesson.line}`),
        state.hasKey && !lesson.preparing && iconButton("sound", strings.hear, send({ type: "hear" }), { "data-focus": "hear" }),
      ),
      lesson.written && h("p", { class: "label" }, strings.written),
      lesson.live && h("p", { class: "label" }, strings.live),
    ),
    ...(lesson.sample ? [h("pre", { class: "sample" }, lesson.sample)] : []),
    h("div", { class: "turns", "aria-live": "polite" }, ...lesson.turns.map(renderTurn)),
  ];
  if (!lesson.answered) {
    if (state.activity === "idle") {
      parts.push(
        h(
          "div",
          { class: "choices" },
          !lesson.preparing && h("button", { class: "secondary", "data-focus": "reveal", onclick: send({ type: "reveal" }) }, strings.reveal),
          h("button", { class: "link", "data-focus": "next", onclick: send({ type: "next", id: lesson.id }) }, strings.skip),
        ),
      );
    }
    return parts;
  }
  if (lesson.picture) parts.push(renderPicture(lesson.picture, state.language, lesson.id));
  parts.push(lesson.challenge ? renderChallenge(lesson.challenge) : h("div", { class: "choices" }, nextButton(), waitingNote()));
  parts.push(...renderSteps(lesson));
  return parts;
}

function renderTurn(turn: Turn): HTMLElement {
  const you = turn.who === "you";
  const time = turn.seconds === undefined ? "" : ` ${clockTime(Math.round(turn.seconds))}`;
  return h("div", { class: `turn ${turn.who}` }, you && h("p", { class: "label" }, STRINGS[state.language].you + time), h("p", {}, turn.text));
}

const nextButton = () =>
  h("button", { class: "primary", "data-focus": "next", onclick: send({ type: "next", id: state.lesson!.id }) }, state.waiting > 0 ? STRINGS[state.language].next : STRINGS[state.language].finish);

const waitingNote = () => state.waiting > 0 && h("span", { class: "goal" }, STRINGS[state.language].waiting(state.waiting));

/** Where the learner has got to with this concept. The tick marks say it without colour. */
function renderSteps(lesson: LessonView): HTMLElement[] {
  const { status } = lesson;
  if (!status) return [];
  const strings = STRINGS[state.language];
  const reached = CONCEPT_STEPS.indexOf(status);
  return [
    h(
      "section",
      { class: "steps" },
      h("p", { class: "label" }, lesson.title),
      h(
        "ol",
        { "aria-label": strings.steps },
        ...CONCEPT_STEPS.map((step, i) =>
          h("li", { class: i <= reached && "reached", "aria-current": i === reached && "step" }, i <= reached && icon("check"), strings.status[step]),
        ),
      ),
    ),
  ];
}

function renderChallenge(challenge: NonNullable<LessonView["challenge"]>): HTMLElement {
  const strings = STRINGS[state.language];
  if (challenge.status === "fixed") {
    return h("section", { class: "challenge" }, h("h2", {}, challenge.message!), h("div", { class: "choices" }, nextButton(), waitingNote()));
  }
  const open = challenge.status === "ready" ? strings.sandbox : strings.openAgain;
  const hint = challenge.status === "open" ? strings.saveToCheck : challenge.body;
  return h(
    "section",
    { class: "challenge" },
    h("h2", {}, challenge.title),
    h("p", { class: "label", role: "status" }, challenge.message ?? hint),
    challenge.live && h("p", { class: "label" }, strings.live),
    h(
      "div",
      { class: "choices" },
      h("button", { class: "primary", "data-focus": "sandbox", onclick: send({ type: "sandbox" }) }, icon("flask"), open),
      h("span", { class: "goal" }, challenge.goal),
      h("button", { class: "link", "data-focus": "next", onclick: send({ type: "next", id: state.lesson!.id }) }, strings.skipFix),
    ),
  );
}

vscode.postMessage({ type: "ready" });
