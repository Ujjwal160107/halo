import type { FromView } from "../shared/view";
import { h } from "./dom";
import type { Strings } from "./strings";

type Send = (message: Extract<FromView, { type: "example" | "raceExample" }>) => void;

/** For a learner with no agent chat yet. Quiet, because their own project is the way in, and left out with free access. */
export const exampleButtons = (strings: Strings, hasKey: boolean, send: Send) => [
  h("button", { type: "button", class: "link", "data-focus": "example", onclick: () => send({ type: "example" }) }, strings.example(hasKey)),
  h("button", { type: "button", class: "link", "data-focus": "race", onclick: () => send({ type: "raceExample" }) }, strings.raceExample),
];
