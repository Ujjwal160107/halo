import type { FromView } from "../shared/view";
import { h } from "./dom";
import type { Strings } from "./strings";

type Send = (message: Extract<FromView, { type: "example" | "raceExample" }>) => void;

export const exampleButton = (strings: Strings, hasKey: boolean, send: Send, style: "primary" | "link" = "primary") =>
  h("button", { type: "button", class: style, "data-focus": "example", onclick: () => send({ type: "example" }) }, strings.example(hasKey));

/** Both ways in for a learner with nothing else to do. The first is the one lit button. */
export const exampleButtons = (strings: Strings, hasKey: boolean, send: Send) => [
  exampleButton(strings, hasKey, send),
  h("button", { type: "button", class: "secondary", "data-focus": "race", onclick: () => send({ type: "raceExample" }) }, strings.raceExample),
];
