import { RECORDING_LIMIT_SECONDS, type Activity, type FromView, type ViewState } from "../shared/view";
import { clockTime, h, icon, iconButton, setText } from "./dom";
import type { FocusName } from "./focus";
import { stringsFor } from "./strings";

export interface VoiceBar {
  /** The "Speaking…" row, then the dock. They stay in the page, so typing is never interrupted. */
  elements: HTMLElement[];
  update(state: ViewState): void;
  showLevel(level: number): void;
  play(audio: string): void;
  stop(): void;
  /** Where the learner carries on: the text field, or the way to unlock it. */
  field(): HTMLElement;
}

/** The mic, the text field and Halo's voice. `resize` wraps a change that takes space from the lesson above. `moveTo` puts focus on a control, or on what replaces it. */
export function createVoiceBar(send: (message: FromView) => void, resize: (change: () => void) => void, moveTo: (name: FocusName) => void): VoiceBar {
  let activity: Activity = "idle";
  let lessonId: string | undefined;
  let playing: HTMLAudioElement | undefined;
  let clock: number | undefined;

  const mic = h("button", { type: "button", class: "mic", "data-focus": "mic", onclick: () => !isBusy() && send({ type: "mic" }) });
  const bars = Array.from({ length: 18 }, () => h("i"));
  const doing = h("span", { class: "doing", role: "status" });
  const time = h("span", { class: "time label", "aria-hidden": true });
  const credit = () => h("span", { class: "credit" }, "Voice by Sarvam");
  const voice = h("div", { class: "voice" }, h("div", { class: "meter", "aria-hidden": true }, ...bars), doing, time, credit());
  const input = h("input", { type: "text", autocomplete: "off", maxlength: 1000, "data-focus": "answer" }) as HTMLInputElement;
  const submit = h("button", { type: "submit", class: "send" }, icon("send"));
  const followUpKey = h("button", { class: "link", "data-focus": "follow-up-key", onclick: () => send({ type: "addKey" }) });
  const dock = h("form", { class: "dock", onsubmit: answer }, mic, voice, input, submit);

  // Shown while Halo talks. The text field stays, because the learner may already be replying.
  const playbackError = h("p", { role: "alert", class: "notice", hidden: true });
  let errorMessage = "";
  const speakingText = h("span");
  const hush = iconButton("stop", "", stop);
  const speaking = h("div", { class: "speaking", hidden: true }, icon("sound"), speakingText, credit(), hush);

  const isBusy = () => activity === "transcribing" || activity === "thinking";

  function answer(event: Event): void {
    event.preventDefault();
    if (dock.hidden || !input.value.trim() || activity !== "idle") return;
    // From the Send button too: typing carries on here once Halo has replied.
    input.focus();
    const text = input.value;
    input.value = "";
    send({ type: "answer", text });
  }

  function update({ activity: next, language, freeAccess, lesson, hasKey, recordingSupported }: ViewState): void {
    const strings = stringsFor({ language, freeAccess });
    errorMessage = strings.topics.playbackError;
    const previous = activity;
    activity = next;
    const listening = activity === "listening";

    // The first answer works locally. Asking another question requires Sarvam. A recording can always be stopped.
    const needsKey = !!lesson?.answered && !hasKey && !listening;
    followUpKey.hidden = !needsKey;
    followUpKey.textContent = strings.followUpKey;
    dock.hidden = !lesson || needsKey;
    mic.hidden = !listening && (!hasKey || recordingSupported === false);
    dock.dataset.activity = activity;
    mic.replaceChildren(icon(listening ? "stop" : "mic"));
    label(mic, listening ? strings.stop : strings.speak);
    // Not `disabled`, which would drop keyboard focus as soon as the learner stops recording.
    mic.setAttribute("aria-disabled", String(isBusy()));
    setText(doing, listening ? strings.listening : (strings.busy[activity] ?? ""));
    speakingText.textContent = strings.speaking;
    label(hush, strings.hush);
    input.placeholder = lesson?.answered ? strings.askMore : strings.placeholder;
    input.setAttribute("aria-label", input.placeholder);
    submit.setAttribute("aria-label", strings.send);

    if (listening && previous !== "listening") startClock();
    if (!listening) clearInterval(clock);
    if (lesson?.id !== lessonId) input.value = "";
    lessonId = lesson?.id;
  }

  const field = () => (dock.hidden ? followUpKey : input);

  function label(control: HTMLElement, text: string): void {
    control.setAttribute("aria-label", text);
    control.title = text;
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
    for (let i = 0; i < bars.length - 1; i++) bars[i]!.style.height = bars[i + 1]!.style.height;
    bars.at(-1)!.style.height = `${Math.round(12 + level * 88)}%`;
  }

  function play(audio: string): void {
    stop();
    const next = new Audio(`data:audio/wav;base64,${audio}`);
    playing = next;
    const show = (on: boolean) => () => {
      if (playing !== next) return;
      // The stop button is about to go, whether it was pressed or the audio ran out.
      const leaving = !on && speaking.contains(document.activeElement);
      if (leaving) hush.blur();
      resize(() => (speaking.hidden = !on));
      if (leaving) moveTo("mic");
    };
    next.addEventListener("playing", show(true));
    const failed = () => {
      if (playing !== next) return;
      show(false)();
      playing = undefined;
      playbackError.textContent = errorMessage;
      playbackError.hidden = false;
    };
    next.addEventListener("error", failed);
    next.addEventListener("ended", show(false));
    next.addEventListener("pause", show(false));
    void next.play().catch(failed);
  }

  function stop(): void {
    const clip = playing;
    playing = undefined;
    playbackError.hidden = true;
    const leaving = speaking.contains(document.activeElement);
    if (leaving) hush.blur();
    if (!speaking.hidden) resize(() => (speaking.hidden = true));
    clip?.pause();
    if (leaving) moveTo("mic");
  }

  return { elements: [playbackError, speaking, dock, followUpKey], update, showLevel, play, stop, field };
}
