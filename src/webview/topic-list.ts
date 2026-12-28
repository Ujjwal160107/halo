import { createStudyControls } from "./topic-study";
import { isKeyProblem, type AgentStatus, type Language } from "../shared/view";
import { h, icon, iconButton, speech } from "./dom";
import { keyNote } from "./key-note";
import { STRINGS, type Strings } from "./strings";
import { SOURCES, chatName, chatTime, screenFor, type ChatState, type ChatSummary, type Request, type Screen, type TopicAction } from "./topic-state";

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
  agent: AgentStatus;
  /** With a lesson open, topics fold into a disclosure above it. */
  lessonOpen: boolean;
  /** The learner asked for that lesson. One that arrives by itself does not close what they are reading. */
  lessonAsked: boolean;
  /** Shown last when no lesson is open, such as the learner's progress. */
  extra?: HTMLElement[];
}

export interface TopicList {
  element: HTMLElement;
  update(view: TopicView): void;
}

export function createTopicList(mascotUrl: string, send: (action: TopicAction) => void): TopicList {
  let view: TopicView;
  let strings: Strings;
  let open = false;
  let shownResult = "";

  // These stay in place across redraws: replacing a live region makes screen readers miss or repeat it.
  const toggle = h("button", { type: "button", class: "topics-toggle", "aria-controls": "topics-body", "data-focus": "chat-toggle", onclick: flip });
  const head = h("div");
  const result = h("div", { class: "topic-result", "aria-live": "polite" });
  const study = createStudyControls(send);
  const foot = h("div");
  const body = h("div", { id: "topics-body", class: "topics-body" }, head, result, study.element, foot);
  const status = h("p", { class: "sr-only", role: "status" });
  const element = h("section", { class: "topics", hidden: true }, toggle, body, status);

  function flip(): void {
    open = !open;
    showOpen();
  }

  function showOpen(): void {
    toggle.hidden = !view.lessonOpen;
    toggle.setAttribute("aria-expanded", String(open));
    body.hidden = view.lessonOpen && !open;
  }

  function update(next: TopicView): void {
    const lessonJustOpened = next.lessonOpen && !view?.lessonOpen;
    const languageChanged = next.language !== view?.language;
    view = next;
    strings = STRINGS[view.language];
    const { chat, lessonOpen } = view;
    const focused = element.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.focus : undefined;
    const layoutChanged = element.classList.contains("compact") !== lessonOpen;
    const scroller = lessonOpen ? body : element;
    const scrollTop = scroller.scrollTop;
    const readingAt = resultOffset(lessonOpen ? element : body);

    element.hidden = !chat;
    element.classList.toggle("compact", lessonOpen);
    element.setAttribute("aria-label", strings.topics.title);
    const screen = chat && screenFor(chat);
    const reading = screen?.kind === "topics" && !!screen.request && screen.request.status !== "failed";
    if (lessonJustOpened) open = reading && !view.lessonAsked;
    study.update(chat, strings);
    if (!screen) return;

    const topics = screen.kind === "topics" ? screen : undefined;
    const request = topics?.request;
    toggle.replaceChildren(icon("chevron"), h("span", {}, strings.topics.title), h("span", { class: "label" }, request?.topic ?? topics?.chat.labels.join(", ")));
    head.replaceChildren(...(screen.kind === "topics" ? renderTopics(screen) : renderUnavailable(screen.kind)));
    foot.replaceChildren(...(topics && request?.status === "failed" ? [renderRetry(topics.chat.id, request)] : []), ...(lessonOpen ? [] : renderFoot(screen)));
    const message = screen.kind === "topics" ? "" : strings.topics.unavailable[screen.kind].title;
    if (status.textContent !== message) status.textContent = message;
    showOpen();

    const resultKey = JSON.stringify([topics?.chat.id, request]);
    const resultChanged = resultKey !== shownResult;
    shownResult = resultKey;
    if (languageChanged && !resultChanged && request?.status === "answered") {
      // Only the label is translated. Replacing the answer would have it read out again.
      result.lastElementChild!.textContent = strings.topics.generated;
    } else if (resultChanged || languageChanged) {
      result.replaceChildren(...(request ? renderResult(request) : []));
    }

    // Folding above a lesson changes what scrolls, and leaves less room. Keep the line they were reading, or start at the top.
    if (layoutChanged && reading && !body.hidden) scroller.scrollTop += resultOffset(scroller) - Math.min(readingAt, 8);
    else scroller.scrollTop = scrollTop;
    // An example or a recall question moves the learner to the lesson, and main.ts takes them there.
    if (focused && document.hasFocus() && !(lessonJustOpened && view.lessonAsked)) restoreFocus(focused);
    if (resultChanged && result.hasChildNodes() && !body.hidden) result.scrollIntoView({ block: "nearest" });
  }

  /** How far below the top of what scrolls the explanation starts. */
  const resultOffset = (scroller: HTMLElement) => result.getBoundingClientRect().top - scroller.getBoundingClientRect().top;

  /** The focused control may be gone, for example "Try again" once a retry starts. Stay nearby instead of losing the place. */
  function restoreFocus(name: string): void {
    const target = body.hidden
      ? toggle
      : (element.querySelector<HTMLElement>(`[data-focus="${name}"]:not([hidden])`) ??
        (name === "chat-quiz" ? body.querySelector<HTMLElement>('[data-focus="chat-option-0"]') : null) ??
        body.querySelector<HTMLElement>('[aria-pressed="true"]') ??
        body.querySelector<HTMLElement>("button, select"));
    target?.focus({ preventScroll: true });
  }

  const button = (style: string, name: string, action: TopicAction, label: string) =>
    h("button", { type: "button", class: style, "data-focus": `chat-${name}`, onclick: () => send(action) }, label);

  function renderHeading(text: string, hint?: string): HTMLElement {
    const words = [h(view.lessonOpen ? "h2" : "h1", {}, text), hint && h("p", { class: "label" }, hint)];
    // The lesson below already has the mascot, and there is only ever one.
    return view.lessonOpen ? h("div", {}, ...words) : speech(mascotUrl, ...words);
  }

  function renderUnavailable(kind: Exclude<Screen["kind"], "topics">): HTMLElement[] {
    const { title, hint } = strings.topics.unavailable[kind];
    // Refresh stays put while it works, so keyboard focus does too.
    const parts = kind === "loading" ? [renderSource(strings.topics.title, true), renderHeading(title, hint)] : [renderHeading(title, hint)];
    if (kind === "empty" || kind === "failed") {
      parts.push(h("div", { class: "choices" }, button(view.lessonOpen || exampleFirst(kind) ? "secondary" : "primary", "refresh", { type: "refreshChats" }, strings.topics.refresh)));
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

  function renderTopics({ chat, chats, match, finding, request }: Extract<Screen, { kind: "topics" }>): HTMLElement[] {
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

  function renderResult(request: Request): HTMLElement[] {
    switch (request.status) {
      case "waiting":
        return [h("p", { class: "label" }, strings.topics.explaining(request.topic))];
      case "answered":
        return [h("h2", {}, request.topic), h("p", { class: "topic-answer" }, request.answer), h("p", { class: "label" }, strings.topics.generated)];
      case "failed":
        return [h("p", {}, strings.topics.errors[request.error])];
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

  /** With no chat to pick from, the example is the way in, so it gets the light. */
  const exampleFirst = (kind: Screen["kind"]) => kind === "restricted" || kind === "empty";

  function renderFoot(screen: Screen): HTMLElement[] {
    const { kind } = screen;
    const connectOffered = screen.kind === "topics" && screen.match === "disconnected";
    const working = strings.agent[view.agent];
    const canConnect = view.agent === "off" && kind !== "restricted";
    const example = button(exampleFirst(kind) ? "primary" : "link", "example", { type: "example" }, strings.example(view.hasKey));
    return [
      h(
        "div",
        { class: kind === "topics" ? "topic-more" : "topic-more bare" },
        working ? h("p", { class: "label" }, working) : undefined,
        h("div", { class: "choices" }, example, exampleFirst(kind) && button("secondary", "race", { type: "raceExample" }, strings.raceExample)),
        canConnect &&
          h(
            "div",
            { class: "choices" },
            !connectOffered && button("link", "connect", { type: "connect" }, strings.connect),
            button("link", "connect-codex", { type: "connectCodex" }, strings.connectCodex),
          ),
        !view.hasKey && keyNote(strings, view.agent),
      ),
      ...(view.extra ?? []),
    ];
  }

  return { element, update };
}
