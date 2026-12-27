import type { AgentStatus } from "../shared/view";
import { h } from "./dom";
import { keyPrivacy, type Strings } from "./strings";

/** Redraws replace the element, so whether it is open is kept here. */
let open = false;

/** For a learner without a key: what works already, what a key adds, and what it would share. */
export function keyNote(strings: Strings, agent: AgentStatus): HTMLElement {
  const details = h(
    "details",
    { open, ontoggle: () => (open = details.open) },
    h("summary", { "data-focus": "key-shares" }, strings.keySharesTitle),
    h("p", {}, keyPrivacy(strings, agent)),
  ) as HTMLDetailsElement;
  return h("div", { class: "key-note label" }, h("p", {}, strings.keyGives), details);
}
