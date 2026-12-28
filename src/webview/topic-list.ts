import { isKeyProblem, type Activity, type AgentStatus, type Language, type LessonView, type ViewState } from "../shared/view";
import { h, haloSays, icon, iconButton, setText, speech } from "./dom";
import { exampleButtons } from "./examples";
import type { TopicControl } from "./focus";
import { keyNote } from "./key-note";
import { stringsFor, type Strings } from "./strings";
import { SOURCES, chatName, chatTime, requestKey, screenFor, type ChatState, type ChatSummary, type Request, type Screen, type TopicAction } from "./topic-state";
import { canRecord } from "./mic";
import { createStudyControls } from "./topic-study";

/*
 * The chat topic picker described in docs/CHAT-TOPICS.md.
 *
 * To integrate: create it once, place `element` between the header and <main>, and call `update` on every state.
 * It keeps its own DOM, so a code lesson, its draft and its scroll position are never touched.
 * What to show is worked out in topic-state.ts; this file only draws it.
 */

export interface TopicView {
  /** Missing when there is no local folder. The picker then hides itself. */
  chat?: ChatState;
  language: Language;
  hasKey: boolean;
  recordingSupported?: boolean;
  activity: Activity;
  freeAccess?: ViewState["freeAccess"];
  agent: AgentStatus;
  /** With a lesson open, topics fold into a disclosure above it. */
  lesson?: Pick<LessonView, "id" | "asked">;
  /** Shown last when no lesson is open, such as the learner's progress. */
  extra?: HTMLElement[];
}

export interface TopicList {
  element: HTMLElement;
  update(view: TopicView): void;
  /** Names the step a topic is at, and leaves everything else as it is. */
  showStage(request: Request): void;
  showLevel(level: number): void;
  /** Where to go on once a control in here is gone, for example "Try again" once a retry starts. */
  nearest(): HTMLElement | undefined;
}

export function createTopicList(send: (action: TopicAction) => void, say: (text: string) => void): TopicList {
  let view: TopicView;
  let strings: Strings;
  let open = false;
  let shownResult = "";

  // These stay in place across redraws, so an explanation keeps its scroll position and selection.
  const toggle = h("button", { type: "button", class: "topics-toggle", "aria-controls": "topics-body", "data-focus": "chat-toggle", onclick: flip });
  const head = h("div");
  const result = h("div", { class: "topic-result" });
  const study = createStudyControls(send, say);
  const foot = h("div");
  const body = h("div", { id: "topics-body", class: "topics-body" }, head, result, study.element, foot);
  const status = h("p", { class: "sr-only", role: "status" });
  const element = h("section", { class: "topics", hidden: true }, toggle, body, status);

  function flip(): void {
    open = !open;
    showOpen();
  }

  function showOpen(): void {
    toggle.hidden = !view.lesson;
    toggle.setAttribute("aria-expanded", String(open));
    body.hidden = !!view.lesson && !open;
    if (body.hidden) study.stopRecording();
  }

  function update(next: TopicView): void {
    const old = view?.lesson;
    const lessonJustOpened = !!next.lesson && !old;
    const lessonJustAsked = !!next.lesson?.asked && !(old?.asked && old.id === next.lesson.id);
    const languageChanged = next.language !== view?.language;
    view = next;
    strings = stringsFor(view);
    const { chat } = view;
    const lessonOpen = !!view.lesson;
    const layoutChanged = element.classList.contains("compact") !== lessonOpen;
    const scroller = lessonOpen ? body : element;
    const scrollTop = scroller.scrollTop;
    const readingAt = resultOffset(lessonOpen ? element : body);

    element.hidden = !chat;
    element.classList.toggle("compact", lessonOpen);
    element.setAttribute("aria-label", strings.topics.title);
    const screen = chat && screenFor(chat);
    const reading = screen?.kind === "topics" && !!screen.request && screen.request.status !== "failed";
    // One that arrives by itself does not close what they are reading.
    if (lessonJustAsked) open = false;
    else if (lessonJustOpened) open = reading;
    study.update(chat, strings, canRecord(view) && view.activity === "idle");
    if (!screen) {
      foot.replaceChildren();
      return;
    }

    const topics = screen.kind === "topics" ? screen : undefined;
    const request = topics?.request;
    toggle.replaceChildren(icon("chevron"), h("span", {}, strings.topics.title), h("span", { class: "label" }, request?.topic ?? topics?.chat.labels.join(", ")));
    head.replaceChildren(...(screen.kind === "topics" ? renderTopics(screen) : renderUnavailable(screen.kind)));
    foot.replaceChildren(...(topics && request?.status === "failed" ? [renderRetry(topics.chat.id, request)] : []), ...(lessonOpen ? [] : renderFoot(screen)));
    const message = screen.kind === "topics" ? "" : strings.topics.unavailable[screen.kind].title;
    setText(status, message);
    showOpen();

    const resultKey = `${topics?.chat.id} ${requestKey(request)}`;
    const resultChanged = resultKey !== shownResult;
    shownResult = resultKey;
    if (languageChanged && !resultChanged && request?.status === "answered") {
      // Only the label is translated. Replacing the answer would have it read out again.
      result.lastElementChild!.textContent = strings.topics.generated;
    } else if (resultChanged || languageChanged) {
      result.replaceChildren(...(request ? renderResult(request) : []));
    } else if (request) showStage(request);

    // Folding above a lesson changes what scrolls, and leaves less room. Keep the line they were reading, or start at the top.
    if (layoutChanged && reading && !body.hidden) scroller.scrollTop += resultOffset(scroller) - Math.min(readingAt, 8);
    else scroller.scrollTop = scrollTop;
    if (resultChanged && result.hasChildNodes() && !body.hidden) result.scrollIntoView({ block: "nearest" });
  }

  function showStage(request: Request): void {
    if (request.status === "waiting") setText(result.querySelector<HTMLElement>(".topic-stage")!, stageText(request));
  }

  /** How far below the top of what scrolls the explanation starts. */
  const resultOffset = (scroller: HTMLElement) => result.getBoundingClientRect().top - scroller.getBoundingClientRect().top;

  const nearest = () => {
    if (element.hidden) return undefined;
    return body.hidden ? toggle : (body.querySelector<HTMLElement>('[aria-pressed="true"]') ?? body.querySelector<HTMLElement>("button, select") ?? undefined);
  };

  const button = (style: string, name: TopicControl, action: TopicAction, label: string) =>
    h("button", { type: "button", class: style, "data-focus": `chat-${name}`, onclick: () => send(action) }, label);

  function renderHeading(text: string, hint?: string): HTMLElement {
    const words = [h(view.lesson ? "h2" : "h1", {}, text), hint && h("p", { class: "label" }, hint)];
    // The lesson below already has the large mascot, and there is only ever one.
    return view.lesson ? h("div", {}, ...words) : speech(...words);
  }

  function renderUnavailable(kind: Exclude<Screen["kind"], "topics">): HTMLElement[] {
    const { title, hint } = strings.topics.unavailable[kind];
    // Refresh stays put while it works, so keyboard focus does too.
    const parts = kind === "loading" ? [renderSource(strings.topics.title, true), renderHeading(title, hint)] : [renderHeading(title, hint)];
    if (kind === "empty" || kind === "failed") {
      parts.push(h("div", { class: "choices" }, button(view.lesson || connectFirst(kind) ? "secondary" : "primary", "refresh", { type: "refreshChats" }, strings.topics.refresh)));
    }
    return parts;
  }

  function renderSource(label: Node | string, refreshing: boolean): HTMLElement {
    const { refresh } = strings.topics;
    return h(
      "div",
      { class: "chat-source" },
      h("p", { class: "label" }, label),
      iconButton("refresh", refresh, () => !refreshing && send({ type: "refreshChats" }), {
        "aria-disabled": refreshing && "true",
        "data-focus": "chat-refresh",
      }),
    );
  }

  function renderTopics({ chat, chats, match, finding, fresh, request }: Extract<Screen, { kind: "topics" }>): HTMLElement[] {
    const waiting = request?.status === "waiting";
    const mostRecent = match === "recent" || match === "unmatched" || match === "disconnected";
    const why = mostRecent ? `${strings.topics.match[match]}, ${chatTime(chat.modified)}` : strings.topics.match[match];
    const { noTopics } = strings.topics;
    const empty = chat.labels.length === 0;
    return [
      renderSource(h("span", {}, h("b", {}, SOURCES[chat.source]), ` · ${why}`), false),
      chats.length > 1 && renderSwitcher(chat, chats),
      // Offered beside the reason for it, which a lesson does not hide. The foot then leaves it out.
      match === "disconnected" && h("div", { class: "choices" }, button("link", "connect", { type: "connect" }, strings.connect)),
      empty ? renderHeading(noTopics.title, noTopics.hint) : renderHeading(strings.topics.question, view.hasKey ? undefined : strings.topics.needsKey),
      !empty && h(
        "ul",
        { class: "topic-choices", "aria-label": strings.topics.title },
        ...chat.labels.map((label, index) => {
          const picked = label === request?.topic;
          return h(
            "li",
            {},
            h(
              "button",
              {
                type: "button",
                class: "topic",
                "aria-pressed": String(picked),
                // Not `disabled`, which would drop keyboard focus while the learner waits.
                "aria-disabled": waiting && "true",
                "data-focus": `chat-topic-${index}`,
                onclick: () => !waiting && explain(chat.id, label),
              },
              picked && icon("check"),
              label,
              // Read out as part of the button's name.
              fresh.includes(label) && h("span", { class: "topic-new" }, ` ${strings.topics.fresh}`),
            ),
          );
        }),
      ),
      ...renderFinding(finding, empty, request?.status === "failed"),
    ].filter((part): part is HTMLElement => !!part);
  }

  /** How the labels were found, and what would find better ones. A failed explanation brings its own buttons, so they are not doubled. */
  function renderFinding(finding: Extract<Screen, { kind: "topics" }>["finding"], empty: boolean, explanationFailed: boolean): HTMLElement[] {
    if (!finding || finding === "ai") return [];
    if (finding === "no-key") return empty ? [
      button("link", "finding-key", { type: "addKey" }, strings.addKey)] : [h("p", { class: "label" }, strings.topics.keywordsOnly)];
    const { topics } = strings;
    const reason = topics.finding[finding];
    const words = finding === "off" ? [!empty && topics.keywordsOnly, reason] : [reason, !empty && finding !== "checking" && topics.showingKeywords];
    const parts = [h("p", { class: "label" }, words.filter(Boolean).join(" "))];
    const action = findingAction(finding, explanationFailed);
    if (action) parts.push(h("div", { class: "choices" }, action));
    return parts;
  }

  function findingAction(finding: keyof Strings["topics"]["finding"], explanationFailed: boolean): HTMLElement | undefined {
    if (finding === "off") return button("link", "enable-topics", { type: "enableTopics" }, strings.topics.enableTopics);
    if (finding === "checking" || finding === "none" || finding === "filtered" || explanationFailed) return undefined;
    if (isKeyProblem(finding)) return button("link", "finding-key", { type: "addKey" }, view.hasKey ? strings.replaceKey : strings.addKey);
    return button("link", "finding-retry", { type: "refreshChats" }, strings.topics.retry);
  }

  function renderSwitcher(current: ChatSummary, chats: ChatSummary[]): HTMLElement {
    const select = h(
      "select",
      {
        "aria-label": strings.topics.switcher,
        "data-focus": "chat-switcher",
        onchange: (event) => send({ type: "selectChat", id: (event.target as HTMLSelectElement).value }),
      },
      ...chats.map((c) => h("option", { value: c.id, selected: c === current }, chatName(c))),
    );
    return h("div", { class: "chat-switcher" }, select);
  }

  function explain(id: string, topic: string): void {
    send(view.hasKey ? { type: "explainTopic", id, topic } : { type: "addKey" });
  }

  const stageText = ({ stage }: Extract<Request, { status: "waiting" }>) => (stage ? strings.topics.stages[stage] : "");

  function renderResult(request: Request): HTMLElement[] {
    switch (request.status) {
      case "waiting":
        return [haloSays(h("p", { class: "label" }, strings.topics.explaining(request.topic)), h("p", { class: "label topic-stage" }, stageText(request)))];
      case "answered":
        return [haloSays(h("h2", {}, request.topic), h("p", { class: "topic-answer" }, request.answer)), h("p", { class: "label" }, strings.topics.generated)];
      case "failed":
        return [haloSays(h("p", {}, strings.topics.errors[request.error]))];
    }
  }

  function renderRetry(id: string, { topic, error }: Extract<Request, { status: "failed" }>): HTMLElement {
    const keyTrouble = isKeyProblem(error);
    return h(
      "div",
      { class: "choices" },
      keyTrouble && button("secondary", "key", { type: "addKey" }, strings.replaceKey),
      h(
        "button",
        { type: "button", class: keyTrouble ? "link" : "secondary", "data-focus": "chat-retry", onclick: () => explain(id, topic) },
        strings.topics.retry,
      ),
    );
  }

  /** With no chat to pick from, connecting an agent is the way in, so it gets the light. */
  const connectFirst = (kind: Screen["kind"]) => kind === "empty" && view.agent === "off";

  function renderFoot(screen: Screen): HTMLElement[] {
    const { kind } = screen;
    const connectOffered = screen.kind === "topics" && screen.match === "disconnected";
    const working = strings.agent[view.agent];
    const canConnect = view.agent === "off" && kind !== "restricted";
    const lit = connectFirst(kind);
    return [
      h(
        "div",
        { class: kind === "topics" ? "topic-more" : "topic-more bare" },
        working ? h("p", { class: "label" }, working) : undefined,
        canConnect &&
          h(
            "div",
            { class: "choices" },
            !connectOffered && button(lit ? "primary" : "link", "connect", { type: "connect" }, strings.connect),
            button(lit ? "secondary" : "link", "connect-codex", { type: "connectCodex" }, strings.connectCodex),
          ),
        !view.freeAccess && (kind === "restricted" || kind === "empty") && h("div", { class: "choices" }, ...exampleButtons(strings, view.hasKey, send)),
        !view.hasKey && keyNote(strings, view.agent),
      ),
      ...(view.extra ?? []),
    ];
  }

  return { element, update, showStage, showLevel: study.showLevel, nearest };
}
