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
const send = (message: FromView) => () => post(message);

/** The learner asked for the next lesson, so it may take the place of what they are reading. */
let lessonAsked = false;
function post(message: FromView): void {
  if (["example", "raceExample", "recall"].includes(message.type)) lessonAsked = true;
  else if (message.type === "explainTopic") lessonAsked = false;
  vscode.postMessage(message);
}

const app = document.getElementById("app")!;
const mascotUrl = app.dataset.mascot!;
let state: ViewState;
/** The control the learner was on, and the lesson it belonged to. Outlives the control, which a redraw may remove. */
let place: { name: string; lesson?: string } | undefined;

const top = h("header");
const main = h("main");
const noticeText = h("p", { role: "status" });
const noticeKey = h("button", { class: "link", "data-focus": "notice-key", onclick: send({ type: "addKey" }) });
const notice = h("div", { class: "notice" }, noticeText, noticeKey);
const voice = createVoiceBar(post, keepReplyInView, moveTo);
const topics = createTopicList(mascotUrl, post);
// Never redrawn, so a screen reader hears each thing once.
const announcer = h("p", { class: "sr-only", role: "status" });
app.append(top, topics.element, main, notice, ...voice.elements, announcer);

// The learner may be in the editor when a control goes. Focus waits for them to come back.
window.addEventListener("focus", returnToPlace);
document.addEventListener("pointerdown", () => (place = undefined));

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
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body) place = active.dataset.focus ? { name: active.dataset.focus, lesson: before?.lesson?.id } : undefined;
  document.documentElement.lang = LANGUAGES[state.language].tag;

  top.replaceChildren(...renderTop());
  main.replaceChildren(...(state.lesson ? renderLesson(state.lesson) : renderEmpty()));
  renderNotice();
  // There is nothing to answer while the question is still being written.
  voice.update(state.lesson?.preparing ? { ...state, lesson: undefined } : state);
  topics.update({ ...state, lessonOpen: !!state.lesson, lessonAsked, extra: state.lesson ? [] : renderLearned() });
  if (state.lesson) lessonAsked = false;
  returnToPlace();
  announce(before);

  const lesson = state.lesson;
  if (lesson?.id !== before?.lesson?.id) {
    main.scrollTop = 0;
  } else if (lesson && lesson.turns.length > before!.lesson!.turns.length) {
    main.querySelector(".turn:last-child")?.scrollIntoView({ block: "nearest" });
  } else if (lesson?.challenge && lesson.challenge.status !== before!.lesson!.challenge?.status) {
    main.querySelector(".challenge")?.scrollIntoView({ block: "nearest" });
  }
}

/** Puts the learner back after a redraw, unless they have moved somewhere else or are not in the panel. */
function returnToPlace(): void {
  if (!place || document.activeElement !== document.body || !document.hasFocus()) return;
  const target = destination(place);
  // Back on the same control, what they were reading stays where it was.
  target?.focus({ preventScroll: target.dataset.focus === place.name });
}

function moveTo(name: string): void {
  place = { name, lesson: state.lesson?.id };
  returnToPlace();
}

const find = (name: string) => [...document.querySelectorAll<HTMLElement>(`[data-focus="${name}"]`)].find((control) => control.offsetParent);

/** The same control, or what to do next once it is gone. Undefined while Halo is busy: the next state tries again. */
function destination({ name, lesson }: NonNullable<typeof place>): HTMLElement | undefined {
  const sameLesson = lesson === state.lesson?.id;
  const control = find(name);
  // "Skip" on a new lesson is not the button they pressed on the last one.
  if (control && (sameLesson || name !== "next")) return control;
  if (state.activity !== "idle") return undefined;
  if (state.lesson) return name === "sandbox" && sameLesson ? find("next") : voice.field();
  if (name.endsWith("key")) return find("sound");
  return find("chat-topic-0") ?? find("example") ?? find("chat-example") ?? find("chat-refresh");
}

/** Says what is new since the last state. A redraw or a change of language is not news. */
function announce(before: ViewState | undefined): void {
  if (!before) return;
  const news: (string | undefined)[] = [];
  const { lesson } = state;
  const wait = lesson?.preparing || before.lesson?.preparing;
  if (lesson && wait && state.language === before.language && lesson.question !== before.lesson?.question) news.push(lesson.question);
  if (!lesson) {
    if (state.agent !== before.agent) news.push(STRINGS[state.language].agent[state.agent]);
  } else if (lesson.id === before.lesson?.id) {
    news.push(...lesson.turns.slice(before.lesson.turns.length).filter((turn) => turn.who === "halo").map((turn) => turn.text));
    const [now, then] = [lesson.challenge, before.lesson.challenge];
    const reworded = state.language === before.language && now?.message !== then?.message;
    if (now && (now.status !== then?.status || now.checks !== then.checks || reworded)) news.push(resultOf(now));
  }
  const text = news.filter(Boolean).join(" ");
  // A new element each time, because the same words again would otherwise change nothing.
  if (text) announcer.replaceChildren(h("span", {}, text));
}

/** What the last check of the fix found, or how to get it checked. */
const resultOf = ({ status, message }: Challenge) => message ?? (status === "open" ? STRINGS[state.language].saveToCheck : undefined);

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
    "aria-label": strings.language,
    "data-focus": "language",
    onchange: (event) => post({ type: "language", language: (event.target as HTMLSelectElement).value as ViewState["language"] }),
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
      h("h1", {}, strings.agent[state.agent] ?? strings.empty),
      h("p", { class: "label" }, state.agent === "off" ? strings.emptyHint : strings.connectedHint),
      h("button", { class: "primary", "data-focus": "example", onclick: send({ type: "example" }) }, strings.example(state.hasKey)),
      h("button", { class: "secondary", "data-focus": "race", onclick: send({ type: "raceExample" }) }, strings.raceExample),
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
      h("h1", {}, lesson.question),
      h(
        "p",
        { class: "where label" },
        lesson.sample
          ? strings.recallSample
          : h("button", { class: "link", title: strings.showCode, "data-focus": "code", onclick: send({ type: "code" }) }, `${lesson.file.split("/").at(-1)}, ${strings.line} ${lesson.line}`),
        state.hasKey && !lesson.preparing && iconButton("sound", strings.hear, send({ type: "hear" }), { "data-focus": "hear" }),
      ),
      lesson.written && h("p", { class: "label" }, strings.written),
      lesson.live && h("p", { class: "label" }, strings.live),
    ),
    ...(lesson.sample ? [h("pre", { class: "sample" }, lesson.sample)] : []),
    h("div", { class: "turns" }, ...lesson.turns.map(renderTurn)),
  ];
  if (!lesson.answered) {
    if (state.activity === "idle") {
      parts.push(
        h(
          "div",
          { class: "choices" },
          !lesson.preparing && h("button", { class: "secondary", "data-focus": "reveal", onclick: send({ type: "reveal" }) }, strings.reveal),
          h("button", { class: "link", "data-focus": "next", onclick: send({ type: "next", id: lesson.id }) }, strings.skip),
          state.hasKey && !lesson.preparing && state.recordingSupported === false && h("p", { class: "label" }, strings.typeOnly),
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

type Challenge = NonNullable<LessonView["challenge"]>;

function renderChallenge(challenge: Challenge): HTMLElement {
  const strings = STRINGS[state.language];
  if (challenge.status === "fixed") {
    return h("section", { class: "challenge" }, h("h2", {}, challenge.message!), h("div", { class: "choices" }, nextButton(), waitingNote()));
  }
  const open = challenge.status === "ready" ? strings.sandbox : strings.openAgain;
  return h(
    "section",
    { class: "challenge" },
    h("h2", {}, challenge.title),
    h("p", { class: "label" }, resultOf(challenge) ?? challenge.body),
    h(
      "div",
      { class: "choices" },
      h("button", { class: "primary", "data-focus": "sandbox", onclick: send({ type: "sandbox" }) }, icon("flask"), open),
      h("span", { class: "goal" }, challenge.goal),
      h("button", { class: "link", "data-focus": "next", onclick: send({ type: "next", id: state.lesson!.id }) }, strings.skipFix),
    ),
  );
}

post({ type: "ready" });
