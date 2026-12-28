import { CONCEPT_STEPS, type FromView, type LessonView, type ToView, type Turn, type ViewState } from "../shared/view";
import { createAnnouncer, resultOf, type Challenge } from "./announcer";
import { clockTime, h, haloSays, icon, iconButton, learnerSays, mascot, setText, speech } from "./dom";
import { exampleButtons } from "./examples";
import { createFocusKeeper, find, type FocusName } from "./focus";
import { createPicture } from "./picture";
import { keyNote } from "./key-note";
import { createQuiz } from "./quiz";
import { LANGUAGES, STRINGS, stringsFor } from "./strings";
import { createTopicList } from "./topic-list";
import { movedOn } from "./topic-state";
import { createVoiceBar } from "./voice-bar";
import "./style.css";

declare function acquireVsCodeApi(): { postMessage(message: FromView): void };
const vscode = acquireVsCodeApi();
const post = (message: FromView) => vscode.postMessage(message);
const send = (message: FromView) => () => post(message);

const app = document.getElementById("app")!;
let state: ViewState;

const top = h("header");
const main = h("main");
const noticeText = h("p", { role: "status" });
const noticeKey = h("button", { class: "link", "data-focus": "notice-key", onclick: send({ type: "addKey" }) });
const notice = h("div", { class: "notice" }, noticeText, noticeKey);
const voice = createVoiceBar(post, keepReplyInView, (name) => focus.moveTo(name));
const announcer = createAnnouncer();
const recallQuiz = createQuiz("recall", post, announcer.say);
const topics = createTopicList(post, announcer.say);
const picture = createPicture(announcer.say);
const focus = createFocusKeeper(nextControl);
app.append(top, topics.element, main, notice, ...voice.elements, announcer.element);

window.addEventListener("message", ({ data }: MessageEvent<ToView>) => {
  if (data.type === "state") {
    const before = state;
    state = data.state;
    render(before);
  } else if (data.type === "level") {
    voice.showLevel(data.level);
    topics.showLevel(data.level);
  }
  else if (data.type === "play") voice.play(data);
  else voice.stop();
});

/** Makes a change that may shrink the lesson. A reply that was in view stays in view. */
function keepReplyInView(change: () => void): void {
  const reply = main.querySelector(".turns > :last-child");
  const hidden = () => (reply ? reply.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom : 0);
  const wasVisible = !!reply && hidden() <= 1 && reply.getBoundingClientRect().bottom > main.getBoundingClientRect().top;
  change();
  // Only what the change covered. A learner who scrolled past the reply stays where they are.
  if (wasVisible) main.scrollTop += Math.max(0, hidden());
}

function render(before: ViewState | undefined): void {
  const step = movedOn(before, state);
  if (step) return topics.showStage(step);
  const { lesson } = state;
  document.documentElement.lang = LANGUAGES[state.language].tag;
  focus.redraw(lesson?.id, () => {
    top.replaceChildren(...renderTop());
    main.replaceChildren(...(lesson ? renderLesson(lesson) : renderEmpty()));
    const recall = state.topicRecall;
    const extra = lesson ? [] : renderLearned();
    if (recall) {
      const { title, language, quiz } = recall;
      const strings = STRINGS[language];
      const section = h("section", { class: "topic-study topic-recall", lang: LANGUAGES[language].tag },
        h("h2", {}, strings.recallOffer(title)), h("div", {}, ...recallQuiz(quiz, strings.topics)));
      if (lesson || !state.chat) main.append(section);
      else extra.unshift(section);
    }
    renderNotice();
    // There is nothing to answer while the question is still being written.
    voice.update(lesson?.preparing ? { ...state, lesson: undefined } : state);
    topics.update({ ...state, extra });
  });
  announcer.update(state);

  if (lesson?.id !== before?.lesson?.id) {
    main.scrollTop = 0;
  } else if (lesson && lesson.turns.length > before!.lesson!.turns.length) {
    main.querySelector(".turns > :last-child")?.scrollIntoView({ block: "nearest" });
  } else if (lesson?.challenge && lesson.challenge.status !== before!.lesson!.challenge?.status) {
    main.querySelector(".challenge")?.scrollIntoView({ block: "nearest" });
  }
}

const OPENS_A_LESSON: FocusName[] = ["example", "race", "recall"];
const ADDS_A_KEY: FocusName[] = ["key", "notice-key", "follow-up-key"];

/** Where the learner goes from the control they were on: back to it, or on to what comes next once it is gone. */
function nextControl(name: FocusName, sameLesson: boolean): HTMLElement | undefined {
  const control = find(name);
  // "Skip" on a new lesson is not the button they pressed on the last one.
  if (control && (sameLesson || name !== "next")) return control;
  if (state.lesson && OPENS_A_LESSON.includes(name)) return voice.field();
  if (name === "recall" && state.topicRecall) return find("recall-option-0");
  if (name === "chat-quiz") return find("chat-option-0") ?? topics.nearest();
  if (name === "chat-mic") return find("chat-question") ?? topics.nearest();
  if (name.startsWith("chat-")) return topics.nearest();
  if (state.activity !== "idle") return undefined;
  if (state.lesson) return name === "sandbox" && sameLesson ? find("next") : voice.field();
  if (ADDS_A_KEY.includes(name)) return find("sound");
  return find("chat-topic-0") ?? find("example") ?? find("chat-refresh");
}

function renderNotice(): void {
  const strings = stringsFor(state);
  notice.hidden = !state.notice;
  setText(noticeText, state.notice ?? "");
  noticeKey.hidden = !state.noticeAboutKey;
  noticeKey.textContent = state.hasKey ? strings.replaceKey : strings.addKey;
}

function renderTop(): HTMLElement[] {
  const strings = stringsFor(state);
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
  const strings = stringsFor(state);
  return [
    h(
      "div",
      { class: "empty" },
      mascot(),
      h("h1", {}, strings.agent[state.agent] ?? strings.empty),
      h("p", { class: "label" }, state.agent === "off" ? strings.emptyHint : strings.connectedHint),
      h("button", { type: "button", class: "primary", "data-focus": "open-folder", onclick: send({ type: "openFolder" }) }, strings.openFolder),
      !state.freeAccess && h("div", { class: "choices" }, ...exampleButtons(strings, state.hasKey, post)),
      !state.hasKey && keyNote(strings, state.agent),
    ),
    ...renderLearned(),
  ];
}

/** What the learner has met, led by anything ready to be recalled. */
const renderLearned = () => [...renderRecall(), ...renderProgress()];

function renderRecall(): HTMLElement[] {
  if (!state.recall) return [];
  const strings = stringsFor(state);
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
  const strings = stringsFor(state);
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
  const strings = stringsFor(state);
  const parts: HTMLElement[] = [
    speech(
      h("h1", {}, lesson.question),
      h(
        "p",
        { class: "where label" },
        lesson.sample
          ? strings.recallSample
          : h("button", { class: "link", title: strings.showCode, "data-focus": "code", onclick: send({ type: "code" }) }, `${lesson.file.split("/").at(-1)}, ${strings.line.toLowerCase()} ${lesson.line}`),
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
  if (lesson.picture) parts.push(picture.render(lesson.picture, state.language, lesson.id));
  parts.push(lesson.challenge ? renderChallenge(lesson.challenge) : h("div", { class: "choices" }, nextButton(), waitingNote()));
  parts.push(...renderSteps(lesson));
  return parts;
}

function renderTurn(turn: Turn): HTMLElement {
  const time = turn.seconds === undefined ? "" : ` ${clockTime(Math.round(turn.seconds))}`;
  return turn.who === "you" ? learnerSays(stringsFor(state).you + time, turn.text) : haloSays(h("p", {}, turn.text));
}

const nextButton = () =>
  h("button", { class: "primary", "data-focus": "next", onclick: send({ type: "next", id: state.lesson!.id }) }, state.waiting > 0 ? stringsFor(state).next : stringsFor(state).finish);

const waitingNote = () => state.waiting > 0 && h("span", { class: "goal" }, stringsFor(state).waiting(state.waiting));

/** Where the learner has got to with this concept. The tick marks say it without colour. */
function renderSteps(lesson: LessonView): HTMLElement[] {
  const { status } = lesson;
  if (!status) return [];
  const strings = stringsFor(state);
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

function renderChallenge(challenge: Challenge): HTMLElement {
  const strings = stringsFor(state);
  if (challenge.status === "fixed") {
    return h("section", { class: "challenge" }, haloSays(h("h2", {}, challenge.message!)), h("div", { class: "choices" }, nextButton(), waitingNote()));
  }
  const open = challenge.status === "ready" ? strings.sandbox : strings.openAgain;
  return h(
    "section",
    { class: "challenge" },
    haloSays(h("h2", {}, challenge.title), h("p", { class: "label" }, resultOf(challenge, state.language) ?? challenge.body)),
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
