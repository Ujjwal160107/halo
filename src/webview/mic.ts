import { RECORDING_LIMIT_SECONDS, type Activity } from "../shared/view";
import { clockTime, h, icon, setText } from "./dom";
import type { FocusName } from "./focus";
import type { Strings } from "./strings";

/** Where Halo can hear the learner. The host leaves `recordingSupported` out only in fixtures. */
export const canRecord = (state: { hasKey: boolean; recordingSupported?: boolean }) => state.hasKey && state.recordingSupported !== false;

export const credit = () => h("span", { class: "credit" }, "Voice by Sarvam");

export function nameControl(control: HTMLElement, text: string): void {
  control.setAttribute("aria-label", text);
  control.title = text;
}

/**
 * The mic button, and what stands in for the text field while it is used. The element around both
 * carries `data-activity`. `live` announces the state, where nothing else does.
 * `speak` names the button while it is idle.
 */
export function createMic(name: FocusName, press: () => void, live: boolean, speak = (strings: Strings) => strings.speak) {
  let listening = false;
  let busy = false;
  let clock: number | undefined;

  const button = h("button", { type: "button", class: "mic", "data-focus": name, onclick: () => !busy && press() });
  const bars = Array.from({ length: 18 }, () => h("i"));
  const doing = h("span", { class: "doing", role: live && "status" });
  const time = h("span", { class: "time label", "aria-hidden": true });
  const panel = h("div", { class: "voice" }, h("div", { class: "meter", "aria-hidden": true }, ...bars), doing, time, credit());

  /** `waiting` is for a request that did not come from the mic. */
  function update(activity: Activity, strings: Strings, waiting = false): void {
    const was = listening;
    listening = activity === "listening";
    const open = listening || activity === "opening";
    busy = waiting || activity === "transcribing" || activity === "thinking";
    button.replaceChildren(icon(open ? "stop" : "mic"));
    nameControl(button, open ? strings.stop : speak(strings));
    // Not `disabled`, which would drop keyboard focus as soon as the learner stops recording.
    button.setAttribute("aria-disabled", String(busy));
    setText(doing, listening ? strings.listening : (strings.busy[activity] ?? ""));
    if (listening && !was) startClock();
    if (!listening) clearInterval(clock);
  }

  function startClock(): void {
    for (const bar of bars) bar.style.height = "12%";
    const start = Date.now();
    const tick = () => {
      const seconds = Math.min(RECORDING_LIMIT_SECONDS, Math.floor((Date.now() - start) / 1000));
      time.replaceChildren(clockTime(seconds), h("span", { class: "limit" }, ` / ${clockTime(RECORDING_LIMIT_SECONDS)}`));
    };
    tick();
    clock = window.setInterval(tick, 250);
  }

  function showLevel(level: number): void {
    if (!listening) return;
    for (let i = 0; i < bars.length - 1; i++) bars[i]!.style.height = bars[i + 1]!.style.height;
    bars.at(-1)!.style.height = `${Math.round(12 + level * 88)}%`;
  }

  return { button, panel, update, showLevel };
}
