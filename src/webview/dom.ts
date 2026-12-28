import type { FocusName } from "./focus";

type Child = Node | string | false | undefined;
type Props = Record<string, string | number | boolean | undefined | ((event: Event) => void)> & { "data-focus"?: FocusName };

/** Text always goes in as text, so nothing from code or a model can become markup. */
export function h(tag: string, props: Props = {}, ...children: Child[]): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (typeof value === "function") element.addEventListener(name.slice(2).toLowerCase(), value);
    else element.setAttribute(name, value === true ? "" : String(value));
  }
  element.append(...children.filter((child): child is Node | string => !!child));
  return element;
}

const PATHS = {
  mic: "M9 5.500a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11.500a7 7 0 0 0 14 0M12 18.500V22",
  stop: "M7 7h10v10H7z",
  send: "M5 12h14M13 6l6 6-6 6",
  flask: "M9 3h6M10 3v6.500L4.700 18.300A1.800 1.800 0 0 0 6.300 21h11.400a1.800 1.800 0 0 0 1.600-2.700L14 9.500V3M7.500 15h9",
  sound: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11",
  muted: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5",
  refresh: "M20 5v5h-5M4 19v-5h5M19.500 10A8 8 0 0 0 5.600 7.300M4.500 14a8 8 0 0 0 13.900 2.700",
  check: "M5 12.500l4.500 4.500L19 7.500",
  chevron: "M9 6l6 6-6 6",
};

export function icon(name: keyof typeof PATHS): SVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icon");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}

/** The icon has no words, so the label is also the tooltip. */
export function iconButton(name: keyof typeof PATHS, label: string, onclick: () => void, props: Props = {}): HTMLElement {
  return h("button", { type: "button", class: "quiet", "aria-label": label, title: label, onclick, ...props }, icon(name));
}

/** The host gives the page its address, because a webview cannot load a file by path. */
const mascotUrl = () => document.getElementById("app")!.dataset.mascot!;

const bubble = (...words: Child[]) => h("div", { class: "bubble" }, ...words);

/** The question or heading a screen opens with. Halo is large here, and small beside everything it says after. */
export function speech(...words: Child[]): HTMLElement {
  return h("div", { class: "ask" }, mascot(), bubble(...words));
}

/** One message from Halo. */
export function haloSays(...words: Child[]): HTMLElement {
  return h("div", { class: "says" }, h("img", { class: "avatar", src: mascotUrl(), alt: "Halo" }), bubble(...words));
}

/** One message from the learner. */
export function learnerSays(label: string, text: string): HTMLElement {
  return h("div", { class: "says you" }, bubble(h("p", { class: "label" }, label), h("p", {}, text)));
}

export const mascot = () => h("img", { class: "mascot", src: mascotUrl(), alt: "" });

/** Recordings are always under a minute. */
export const clockTime = (seconds: number) => `0:${String(seconds).padStart(2, "0")}`;

/** Leaves the same words alone: writing them again makes a screen reader repeat them. */
export function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}
