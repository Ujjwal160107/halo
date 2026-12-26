import type { AgentStatus, Language } from "../shared/view";
import { h, icon } from "./dom";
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

    const ready = chat.status === "ready" ? chat : undefined;
    const current = ready?.chats.find((c) => c.id === ready.selected);
    toggle.replaceChildren(icon("chevron"), h("span", {}, strings.title), h("span", { class: "label" }, ready?.topic ?? current?.labels.join(", ")));
    head.replaceChildren(...(ready && current ? renderReady(ready, current) : renderUnavailable(chat)));
    foot.replaceChildren(...(ready && current ? renderRetry(ready, current) : []), ...(lessonOpen ? [] : renderFoot(chat, !!current)));
    const message = current ? "" : strings.unavailable[unavailable(chat)].title;
    if (status.textContent !== message) status.textContent = message;
    showOpen();

    const resultKey = JSON.stringify([view.language, current && ready ? [ready.selected, ready.topic, ready.answer, ready.error] : []]);
    const resultChanged = resultKey !== shownResult;
    if (resultChanged) {
      shownResult = resultKey;
      result.replaceChildren(...(ready && current ? renderResult(ready) : []));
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

  const unavailable = (chat: ChatState) => (chat.status === "ready" ? "empty" : chat.status);
  const button = (style: string, name: string, action: TopicAction, label: string) =>
    h("button", { type: "button", class: style, "data-focus": `chat-${name}`, onclick: () => send(action) }, label);

  function renderHeading(text: string, hint?: string): HTMLElement {
    if (view.lessonOpen) return h("div", {}, h("h2", {}, text), hint && h("p", { class: "label" }, hint));
    return h(
      "div",
      { class: "ask" },
      h("img", { class: "mascot", src: mascotUrl, alt: "" }),
      h("div", {}, h("h1", {}, text), hint && h("p", { class: "label" }, hint)),
    );
  }

  function renderUnavailable(chat: ChatState): HTMLElement[] {
    const strings = STRINGS[view.language].topics;
    const kind = unavailable(chat);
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

  function renderReady(chat: Ready, current: ChatSummary): HTMLElement[] {
    const strings = STRINGS[view.language].topics;
    const loading = isLoading(chat);
    const why = chat.match === "recent" ? `${strings.match.recent}, ${chatTime(current.modified)}` : strings.match[chat.match];
    return [
      renderSource(h("span", {}, h("b", {}, SOURCES[current.source]), ` · ${why}`), false),
      chat.chats.length > 1 && renderSwitcher(chat),
      renderHeading(strings.question, view.hasKey ? undefined : strings.needsKey),
      h(
        "ul",
        { class: "topic-choices", "aria-label": strings.title },
        ...current.labels.map((label, index) => {
          const picked = label === chat.topic;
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
                "aria-disabled": loading && "true",
                "data-focus": `chat-topic-${index}`,
                onclick: () => !loading && explain(current.id, label),
              },
              picked && icon("check"),
              label,
            ),
          );
        }),
      ),
    ].filter((part): part is HTMLElement => !!part);
  }

  function renderSwitcher(chat: Ready): HTMLElement {
    const strings = STRINGS[view.language].topics;
    const select = h(
      "select",
      {
        "aria-label": strings.switcher,
        "data-focus": "chat-switcher",
        onchange: (event) => send({ type: "selectChat", id: (event.target as HTMLSelectElement).value }),
      },
      ...chat.chats.map((c) => h("option", { value: c.id, selected: c.id === chat.selected }, chatName(c))),
    );
    return h("div", { class: "chat-switcher" }, select);
  }

  function explain(id: string, topic: string): void {
    send(view.hasKey ? { type: "explainTopic", id, topic } : { type: "addKey" });
  }

  function renderResult(chat: Ready): HTMLElement[] {
    const strings = STRINGS[view.language].topics;
    if (!chat.topic) return [];
    if (chat.answer) return [h("h2", {}, chat.topic), h("p", { class: "topic-answer" }, chat.answer), h("p", { class: "label" }, strings.generated)];
    if (chat.error) return [h("p", {}, Object.hasOwn(strings.errors, chat.error) ? strings.errors[chat.error]! : strings.failed)];
    return [h("p", { class: "label" }, strings.explaining(chat.topic))];
  }

  function renderRetry(chat: Ready, current: ChatSummary): HTMLElement[] {
    const strings = STRINGS[view.language].topics;
    const { topic } = chat;
    if (!topic || chat.answer || !chat.error) return [];
    const keyTrouble = chat.error === "key" || chat.error === "credits";
    const again = h(
      "button",
      { type: "button", class: keyTrouble ? "link" : "secondary", "data-focus": "chat-retry", onclick: () => explain(current.id, topic) },
      strings.retry,
    );
    return [h("div", { class: "choices" }, ...(keyTrouble ? [button("secondary", "key", { type: "addKey" }, strings.replaceKey)] : []), again)];
  }

  function renderFoot(chat: ChatState, hasTopics: boolean): HTMLElement[] {
    const strings = STRINGS[view.language];
    const working = strings.agent[view.agent];
    // With no trusted workspace the example is the only thing to do, so it gets the light.
    const example = button(chat.status === "restricted" ? "primary" : "link", "example", { type: "example" }, strings.example);
    return [
      h(
        "div",
        { class: hasTopics ? "topic-more" : "topic-more bare" },
        working ? h("p", { class: "label" }, working) : undefined,
        h("div", { class: "choices" }, example, view.agent === "off" && chat.status !== "restricted" && button("link", "connect", { type: "connect" }, strings.connect)),
      ),
      ...(view.extra ?? []),
    ];
  }

  return { element, update };
}

const isLoading = (chat: Ready) => !!chat.topic && !chat.answer && !chat.error;
