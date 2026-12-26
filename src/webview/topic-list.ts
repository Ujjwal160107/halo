import type { AgentStatus, Language } from "../shared/view";
import { h, icon, speech } from "./dom";
import { STRINGS } from "./strings";

/*
 * The chat topic picker described in docs/CHAT-TOPICS.md.
 *
 * To integrate: create it once, place `element` between the header and <main>, and call `update` on every state.
 * It keeps its own DOM, so a code lesson, its draft and its scroll position are never touched.
 * The types below are local until `ViewState.chat` and the three topic actions land in shared/view.ts.
 */

export type ChatSource = "codex" | "claude";

export interface ChatSummary {
  id: string;
  source: ChatSource;
  /** Unix milliseconds. */
  modified: number;
  labels: string[];
}

export type ChatState =
  | { status: "restricted" | "loading" | "empty" | "failed" }
  | {
      status: "ready";
      selected: string;
      match: "title" | "recent" | "chosen";
      chats: ChatSummary[];
      /** Without `answer` or `error`, the explanation is still on its way. */
      topic?: string;
      answer?: string;
      /** A failure code such as "offline". Unknown codes get a general message. */
      error?: string;
    };

export type TopicAction =
  | { type: "refreshChats" }
  | { type: "selectChat"; id: string }
  | { type: "explainTopic"; id: string; topic: string }
  | { type: "addKey" }
  | { type: "connect" }
  | { type: "example" };

export interface TopicView {
  /** Missing when there is no local folder. The picker then hides itself. */
  chat?: ChatState;
  language: Language;
  hasKey: boolean;
  agent: AgentStatus;
  /** With a lesson open, topics fold into a disclosure above it. */
  lessonOpen: boolean;
  /** Shown last when no lesson is open, such as the learner's progress. */
  extra?: HTMLElement[];
}

export interface TopicList {
  element: HTMLElement;
  update(view: TopicView): void;
}

type Ready = Extract<ChatState, { status: "ready" }>;

/** What the picker has to draw. Worked out once per update, so nothing below has to guess. */
export type Screen =
  | { kind: "restricted" | "loading" | "empty" | "failed" }
  | { kind: "topics"; chat: ChatSummary; chats: ChatSummary[]; match: Ready["match"]; request?: Request };

/** An explanation the learner asked for. */
type Request = { topic: string } & ({ status: "waiting" } | { status: "answered"; answer: string } | { status: "failed"; error: string });

export function screenFor(state: ChatState): Screen {
  if (state.status !== "ready") return { kind: state.status };
  const { chats, match } = state;
  const chat = chats.find((c) => c.id === state.selected);
  // The host promised this chat. Say something went wrong instead of claiming there are no topics.
  return chat ? { kind: "topics", chat, chats, match, request: requestIn(state) } : { kind: "failed" };
}

function requestIn({ topic, answer, error }: Ready): Request | undefined {
  if (!topic) return undefined;
  if (answer) return { topic, status: "answered", answer };
  return error ? { topic, status: "failed", error } : { topic, status: "waiting" };
}

const SOURCES: Record<ChatSource, string> = { codex: "Codex", claude: "Claude Code" };

/** A clock time today, a date and time before that. Never relative, because the panel can sit open for hours. */
export function chatTime(modified: number, now = Date.now()): string {
  const date = new Date(modified);
  const today = date.toDateString() === new Date(now).toDateString();
  return new Intl.DateTimeFormat("en-IN", {
    ...(today ? {} : { day: "numeric", month: "short" }),
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/** Two topics and a time are enough to tell similar chats apart. */
export function chatName(chat: ChatSummary, now?: number): string {
  return [SOURCES[chat.source], chat.labels.slice(0, 2).join(", "), chatTime(chat.modified, now)].filter(Boolean).join(" · ");
}

export function createTopicList(mascotUrl: string, send: (action: TopicAction) => void): TopicList {
  let view: TopicView;
  let open = false;
  let shownResult = "";

  // These stay in place across redraws: replacing a live region makes screen readers miss or repeat it.
  const toggle = h("button", { type: "button", class: "topics-toggle", "aria-controls": "topics-body", "data-focus": "chat-toggle", onclick: flip });
  const head = h("div");
  const result = h("div", { class: "topic-result", "aria-live": "polite" });
  const foot = h("div");
  const body = h("div", { id: "topics-body", class: "topics-body" }, head, result, foot);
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
    view = next;
    const { chat, lessonOpen } = view;
    const strings = STRINGS[view.language].topics;
    const focused = element.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.focus : undefined;
    const scroller = lessonOpen ? body : element;
    const scrollTop = scroller.scrollTop;

    element.hidden = !chat;
    element.classList.toggle("compact", lessonOpen);
    element.setAttribute("aria-label", strings.title);
    if (!chat) return;
    if (lessonJustOpened) open = false;

    const screen = screenFor(chat);
    const topics = screen.kind === "topics" ? screen : undefined;
    const request = topics?.request;
    toggle.replaceChildren(icon("chevron"), h("span", {}, strings.title), h("span", { class: "label" }, request?.topic ?? topics?.chat.labels.join(", ")));
    head.replaceChildren(...(screen.kind === "topics" ? renderTopics(screen) : renderUnavailable(screen.kind)));
    foot.replaceChildren(...(topics && request?.status === "failed" ? [renderRetry(topics.chat.id, request)] : []), ...(lessonOpen ? [] : renderFoot(screen.kind)));
    const message = screen.kind === "topics" ? "" : strings.unavailable[screen.kind].title;
    if (status.textContent !== message) status.textContent = message;
    showOpen();

    const resultKey = JSON.stringify([view.language, topics?.chat.id, request]);
    const resultChanged = resultKey !== shownResult;
    if (resultChanged) {
      shownResult = resultKey;
      result.replaceChildren(...(request ? renderResult(request) : []));
    }

    scroller.scrollTop = scrollTop;
    if (focused) restoreFocus(focused);
    if (resultChanged && result.hasChildNodes() && !body.hidden) result.scrollIntoView({ block: "nearest" });
  }

  /** The focused control may be gone, for example "Try again" once a retry starts. Stay nearby instead of losing the place. */
  function restoreFocus(name: string): void {
    const target = body.hidden
      ? toggle
      : (element.querySelector<HTMLElement>(`[data-focus="${name}"]:not([hidden])`) ??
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
    const strings = STRINGS[view.language].topics;
    const { title, hint } = strings.unavailable[kind];
    // Refresh stays put while it works, so keyboard focus does too.
    const parts = kind === "loading" ? [renderSource(strings.title, true), renderHeading(title, hint)] : [renderHeading(title, hint)];
    if (kind === "empty" || kind === "failed") {
      parts.push(h("div", { class: "choices" }, button(view.lessonOpen ? "secondary" : "primary", "refresh", { type: "refreshChats" }, strings.refresh)));
    }
    return parts;
  }

  function renderSource(label: Node | string, refreshing: boolean): HTMLElement {
    const { refresh } = STRINGS[view.language].topics;
    return h(
      "div",
      { class: "chat-source" },
      h("p", { class: "label" }, label),
      h(
        "button",
        {
          type: "button",
          class: "quiet",
          "aria-label": refresh,
          title: refresh,
          "aria-disabled": refreshing && "true",
          "data-focus": "chat-refresh",
          onclick: () => !refreshing && send({ type: "refreshChats" }),
        },
        icon("refresh"),
      ),
    );
  }

  function renderTopics({ chat, chats, match, request }: Extract<Screen, { kind: "topics" }>): HTMLElement[] {
    const strings = STRINGS[view.language].topics;
    const waiting = request?.status === "waiting";
    const why = match === "recent" ? `${strings.match.recent}, ${chatTime(chat.modified)}` : strings.match[match];
    return [
      renderSource(h("span", {}, h("b", {}, SOURCES[chat.source]), ` · ${why}`), false),
      chats.length > 1 && renderSwitcher(chat, chats),
      renderHeading(strings.question, view.hasKey ? undefined : strings.needsKey),
      h(
        "ul",
        { class: "topic-choices", "aria-label": strings.title },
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
    ].filter((part): part is HTMLElement => !!part);
  }

  function renderSwitcher(current: ChatSummary, chats: ChatSummary[]): HTMLElement {
    const strings = STRINGS[view.language].topics;
    const select = h(
      "select",
      {
        "aria-label": strings.switcher,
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
    const strings = STRINGS[view.language].topics;
    switch (request.status) {
      case "waiting":
        return [h("p", { class: "label" }, strings.explaining(request.topic))];
      case "answered":
        return [h("h2", {}, request.topic), h("p", { class: "topic-answer" }, request.answer), h("p", { class: "label" }, strings.generated)];
      case "failed":
        return [h("p", {}, Object.hasOwn(strings.errors, request.error) ? strings.errors[request.error]! : strings.failed)];
    }
  }

  function renderRetry(id: string, { topic, error }: Extract<Request, { status: "failed" }>): HTMLElement {
    const strings = STRINGS[view.language].topics;
    const keyTrouble = error === "key" || error === "credits";
    return h(
      "div",
      { class: "choices" },
      keyTrouble && button("secondary", "key", { type: "addKey" }, strings.replaceKey),
      h(
        "button",
        { type: "button", class: keyTrouble ? "link" : "secondary", "data-focus": "chat-retry", onclick: () => explain(id, topic) },
        strings.retry,
      ),
    );
  }

  function renderFoot(kind: Screen["kind"]): HTMLElement[] {
    const strings = STRINGS[view.language];
    const working = strings.agent[view.agent];
    // With no trusted workspace the example is the only thing to do, so it gets the light.
    const example = button(kind === "restricted" ? "primary" : "link", "example", { type: "example" }, strings.example);
    return [
      h(
        "div",
        { class: kind === "topics" ? "topic-more" : "topic-more bare" },
        working ? h("p", { class: "label" }, working) : undefined,
        h("div", { class: "choices" }, example, view.agent === "off" && kind !== "restricted" && button("link", "connect", { type: "connect" }, strings.connect)),
      ),
      ...(view.extra ?? []),
    ];
  }

  return { element, update };
}
