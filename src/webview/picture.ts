import { simulateLastItem } from "../core/simulate-last-item";
import { totalCalls, type Language, type Picture } from "../shared/view";
import { h } from "./dom";
import type { FocusName } from "./focus";
import { STRINGS } from "./strings";

const SIZES = [10, 100, 1000];
/** Past this, ticks stop being countable, so the rest is said in words. */
const MAX_TICKS = 200;
const format = (n: number) => n.toLocaleString("en-IN");

type CallsPicture = Extract<Picture, { kind: "calls" }>;

const MODES = ["unsafe", "atomic"] as const;

/** What the learner has chosen in the picture of one lesson. */
interface Choices {
  lesson: string;
  size?: number;
  mode: (typeof MODES)[number];
  /** What the ticks last filled in for, so that they do it once per change and not on every redraw. */
  drawn?: string;
}

/** Shows how the code behaves. Remembers what the learner chose for as long as they stay on one lesson. */
export function createPicture(say: (text: string) => void) {
  let choices: Choices | undefined;

  function render(picture: Picture, language: Language, lesson: string): HTMLElement {
    if (choices?.lesson !== lesson) choices = { lesson, mode: "unsafe" };
    switch (picture.kind) {
      case "calls":
        return renderCalls(picture, language, choices, say);
      case "race":
        return renderRace(language, choices, say);
      case "query":
        return renderQuery(picture, language);
      case "path":
        return renderPath(picture, language);
    }
  }

  return { render };
}

/** A few buttons with one pressed. They stay in place when it changes, so keyboard focus does too. */
function renderChoice<T>(options: readonly T[], chosen: T, name: (option: T) => FocusName, text: (option: T) => string, choose: (option: T) => void): HTMLElement[] {
  const press = (option: T) => buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(options[i] === option)));
  const buttons = options.map((option) => h("button", { "data-focus": name(option), onclick: () => (press(option), choose(option)) }, text(option)));
  press(chosen);
  return buttons;
}

function renderCalls(picture: CallsPicture, language: Language, choices: Choices, say: (text: string) => void): HTMLElement {
  const label = STRINGS[language].each(picture.items);
  const figures = h("div");
  const draw = (size: number) => {
    const key = `${size}|${picture.rows.map((row) => row.repeats)}`;
    figures.replaceChildren(...renderFigures(picture, language, size, choices.drawn !== key));
    choices.drawn = key;
  };
  const size = choices.size ?? picture.sampleSize;
  draw(size);
  const sizes = renderChoice(SIZES, size, (n) => `size-${n}`, format, (n) => {
    choices.size = n;
    draw(n);
    say(inWords(picture, language, n));
  });
  return h("section", { class: "picture" }, figures, h("div", { class: "sizes", role: "group", "aria-label": label }, h("span", { class: "label" }, label), ...sizes));
}

/** One connection serving queries in sequence. No wall-clock timing or real DB calls. */
const waitFor = (calls: number, delay: number) => `${format(calls * delay)} ms`;

/** The figures for a size, as a screen reader should say them. */
function inWords({ rows, unit, simulatedQueryMs: delay }: CallsPicture, language: Language, size: number): string {
  const total = totalCalls(rows, size);
  const words = `${format(total)} ${unit}`;
  return delay === undefined ? words : `${words}. ${STRINGS[language].simulatedWait(delay)} ${waitFor(total, delay)}`;
}

function renderFigures({ rows, originalRows, unit, simulatedQueryMs: delay }: CallsPicture, language: Language, size: number, fresh: boolean): HTMLElement[] {
  const strings = STRINGS[language];
  const total = totalCalls(rows, size);
  const before = totalCalls(originalRows ?? rows, size);
  const lines = rows.map((row) => {
    const count = row.repeats ? size : 1;
    const ticks = h("div", { class: "ticks", "aria-hidden": true });
    for (let i = 0; i < Math.min(count, MAX_TICKS); i++) {
      const tick = h("i");
      tick.style.animationDelay = `${Math.min(i * 4, 400)}ms`;
      ticks.append(tick);
    }
    return h(
      "div",
      { class: `calls${row.repeats ? " repeats" : ""}${fresh ? " fresh" : ""}` },
      h("div", { class: "row" }, h("span", {}, `${strings.line} ${row.line}, ${row.label}`), h("span", {}, format(count))),
      ticks,
      count > MAX_TICKS && h("p", { class: "label" }, strings.more(format(count - MAX_TICKS))),
    );
  });
  const count = h(
    "div",
    { class: "count" },
    h("div", {}, ...lines),
    h("p", { class: "total" }, h("span", {}, unit), h("b", {}, format(total)), before !== total && h("span", { class: "was" }, strings.before(format(before)))),
  );
  if (delay === undefined) return [count];
  const wait = waitFor(total, delay);
  return [count, h("p", { class: "label db-wait" }, `${strings.simulatedWait(delay)} `, h("strong", {}, originalRows ? `${waitFor(before, delay)} → ${wait}` : wait))];
}

function renderQuery(picture: Extract<Picture, { kind: "query" }>, language: Language): HTMLElement {
  const strings = STRINGS[language];
  const at = picture.after.indexOf(picture.injected);
  return h(
    "section",
    { class: "picture query" },
    h("p", { class: "label" }, `${strings.typed} (${picture.caption})`),
    h("code", {}, h("mark", {}, picture.injected)),
    h("p", { class: "label" }, strings.becomes),
    h("code", {}, picture.after.slice(0, at), h("mark", {}, picture.injected), picture.after.slice(at + picture.injected.length)),
  );
}

/** What happens to an error, in the order it happens. Butter marks the line where it is lost. */
function renderPath(picture: Extract<Picture, { kind: "path" }>, language: Language): HTMLElement {
  const { line, path } = STRINGS[language];
  const step = (name: keyof typeof path) => {
    const at = picture[name];
    return at && h("li", { class: name }, h("p", { class: "label" }, `${line} ${at.line}. ${path[name]}`), h("code", {}, at.code));
  };
  return h("ol", { class: "picture path" }, step("fails"), step("lost"), step("next"));
}

function renderRace(language: Language, choices: Choices, say: (text: string) => void): HTMLElement {
  const copy = STRINGS[language].race;
  const events = h("ol");
  const total = h("strong");
  const draw = () => {
    const run = simulateLastItem(1, ["A", "B"], choices.mode);
    events.replaceChildren(...run.events.map((event) => h("li", {}, `${event.buyer} ${event.type === "confirm" ? copy.confirm : copy[event.type](event.stock)}`)));
    total.textContent = copy.summary(run.stock, run.confirmed.length);
  };
  draw();
  const modes = renderChoice(MODES, choices.mode, (mode) => `race-${mode}`, (mode) => copy[mode], (mode) => {
    choices.mode = mode;
    draw();
    say(total.textContent!);
  });
  return h("section", { class: "picture race" }, h("h2", {}, copy.title), h("div", { class: "sizes", role: "group", "aria-label": copy.title }, ...modes), events, total);
}
