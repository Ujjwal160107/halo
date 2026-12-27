import { simulateLastItem } from "../core/simulate-last-item";
import { totalCalls, type Language, type Picture } from "../shared/view";
import { h } from "./dom";
import { STRINGS } from "./strings";

const SIZES = [10, 100, 1000];
/** Past this, ticks stop being countable, so the rest is said in words. */
const MAX_TICKS = 200;
const format = (n: number) => n.toLocaleString("en-IN");

/** Remembers the size the learner chose, for as long as they stay on one lesson. */
let chosen: { lesson: string; size: number } | undefined;
let drawn: string | undefined;

export function renderPicture(picture: Picture, language: Language, lesson: string, say: (text: string) => void): HTMLElement {
  if (picture.kind === "race") return renderRace(language, lesson, say);
  if (picture.kind === "query") return renderQuery(picture, language);
  if (picture.kind === "path") return renderPath(picture, language);
  const box = h("section", { class: "picture" });
  const draw = () => box.replaceChildren(...renderCalls(picture, language, lesson, draw, say));
  draw();
  return box;
}

function renderCalls(picture: Extract<Picture, { kind: "calls" }>, language: Language, lesson: string, redraw: () => void, say: (text: string) => void): HTMLElement[] {
  const strings = STRINGS[language];
  const size = chosen?.lesson === lesson ? chosen.size : picture.sampleSize;
  const key = `${lesson}|${size}|${picture.rows.map((r) => r.repeats)}`;
  // Fill in once per change, not on every redraw.
  const fresh = drawn !== key;
  drawn = key;
  const total = totalCalls(picture.rows, size);
  const before = totalCalls(picture.originalRows ?? picture.rows, size);

  // One connection serving queries in sequence. No wall-clock timing or real DB calls.
  const delay = picture.simulatedQueryMs;
  const wait = (calls: number) => format(calls * (delay ?? 0)) + " ms";
  const estimate = delay === undefined ? undefined : h(
    "p", { class: "label db-wait" },
    `${strings.simulatedWait(delay)} `,
    h("strong", {}, picture.originalRows ? `${wait(before)} → ${wait(total)}` : wait(total)),
  );

  const rows = picture.rows.map((row) => {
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
      h("div", { class: "row" }, h("span", {}, `Line ${row.line}, ${row.label}`), h("span", {}, format(count))),
      ticks,
      count > MAX_TICKS && h("p", { class: "label" }, strings.more(format(count - MAX_TICKS))),
    );
  });

  const sizes = h(
    "div",
    { class: "sizes", role: "group", "aria-label": strings.each(picture.items) },
    h("span", { class: "label" }, strings.each(picture.items)),
    ...SIZES.map((n) =>
      h(
        "button",
        {
          "aria-pressed": String(n === size),
          "data-focus": `size-${n}`,
          onclick: () => {
            chosen = { lesson, size: n };
            redraw();
            say(`${format(totalCalls(picture.rows, n))} ${picture.unit}`);
            document.querySelector<HTMLElement>(`[data-focus="size-${n}"]`)?.focus();
          },
        },
        format(n),
      ),
    ),
  );

  return [
    h(
      "div",
      { class: "count" },
      h("div", {}, ...rows),
      h("p", { class: "total" }, h("span", {}, picture.unit), h("b", {}, format(total)), before !== total && h("span", { class: "was" }, strings.before(format(before)))),
    ),
    ...(estimate ? [estimate] : []),
    sizes,
  ];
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
  const strings = STRINGS[language].path;
  const step = (name: keyof typeof strings) => {
    const at = picture[name];
    return at && h("li", { class: name }, h("p", { class: "label" }, `Line ${at.line}. ${strings[name]}`), h("code", {}, at.code));
  };
  return h("ol", { class: "picture path" }, step("fails"), step("lost"), step("next"));
}

let atomicLesson: string | undefined;

function renderRace(language: Language, lesson: string, say: (text: string) => void): HTMLElement {
  const copy = STRINGS[language].race;
  const events = h("ol");
  const total = h("strong");
  const modes = ["unsafe", "atomic"] as const;
  const buttons = modes.map(mode => h("button", {
    "data-focus": `race-${mode}`,
    onclick: () => {
      atomicLesson = mode === "atomic" ? lesson : undefined;
      draw();
      say(total.textContent!);
    },
  }, copy[mode]));

  function draw() {
    const mode = atomicLesson === lesson ? "atomic" : "unsafe";
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(modes[i] === mode)));
    const run = simulateLastItem(1, ["A", "B"], mode);
    events.replaceChildren(...run.events.map(event =>
      h("li", {}, event.buyer + " " + (event.type === "confirm" ? copy.confirm : copy[event.type](event.stock))),
    ));
    total.textContent = copy.summary(run.stock, run.confirmed.length);
  }
  draw();
  return h("section", { class: "picture race" }, h("h2", {}, copy.title),
    h("div", { class: "sizes", role: "group", "aria-label": copy.title }, ...buttons), events, total);
}
