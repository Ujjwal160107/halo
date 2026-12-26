import { RECORDING_LIMIT_SECONDS, type Activity, type FromView, type ViewState } from "../shared/view";
import { clockTime, h, icon, iconButton } from "./dom";
import { STRINGS } from "./strings";

export interface VoiceBar {
  /** The "Speaking…" row, then the dock. They stay in the page, so typing is never interrupted. */
  elements: HTMLElement[];
  update(state: ViewState): void;
  showLevel(level: number): void;
  play(audio: string): void;
  stop(): void;
  /** Puts the learner in the text field. */
  focus(): void;
}

/** The mic, the text field and Halo's voice. `resize` wraps a change that takes space from the lesson above. */
export function createVoiceBar(send: (message: FromView) => void, resize: (change: () => void) => void): VoiceBar {
  let activity: Activity = "idle";
  let lessonId: string | undefined;
  let playing: HTMLAudioElement | undefined;
  let clock: number | undefined;
  /** The learner sent an answer from the keyboard, so typing should carry on where it was. */
  let typing = false;

  const mic = h("button", { type: "button", class: "mic", onclick: () => !isBusy() && send({ type: "mic" }) });
  const bars = Array.from({ length: 18 }, () => h("i"));
  const doing = h("span", { class: "doing", role: "status" });
  const time = h("span", { class: "time label", "aria-hidden": true });
  const credit = () => h("span", { class: "credit" }, "Voice by Sarvam");
  const voice = h("div", { class: "voice" }, h("div", { class: "meter", "aria-hidden": true }, ...bars), doing, time, credit());
  const input = h("input", { type: "text", autocomplete: "off", maxlength: 1000 }) as HTMLInputElement;
  const submit = h("button", { type: "submit", class: "send" }, icon("send"));
  const followUpKey = h("button", { class: "link", "data-focus": "follow-up-key", onclick: () => send({ type: "addKey" }) });
  const dock = h("form", { class: "dock", onsubmit: answer }, mic, voice, input, submit);

  // Shown while Halo talks. The text field stays, because the learner may already be replying.
  const speakingText = h("span");
  const hush = iconButton("stop", "", stop);
  const speaking = h("div", { class: "speaking", hidden: true }, icon("sound"), speakingText, credit(), hush);

  const isBusy = () => activity === "transcribing" || activity === "thinking";

  function answer(event: Event): void {
    event.preventDefault();
    if (dock.hidden || !input.value.trim() || activity !== "idle") return;
    send({ type: "answer", text: input.value });
    input.value = "";
    typing = true;
  }

  function update({ activity: next, language, lesson, hasKey }: ViewState): void {
    const strings = STRINGS[language];
    const previous = activity;
    activity = next;
    const listening = activity === "listening";

    // The first answer works locally. Asking another question requires Sarvam.
    const needsKey = !!lesson?.answered && !hasKey;
    followUpKey.hidden = !needsKey;
    followUpKey.textContent = strings.followUpKey;
    dock.hidden = !lesson || needsKey;
    mic.hidden = !hasKey && !listening;
    dock.dataset.activity = activity;
    mic.replaceChildren(icon(listening ? "stop" : "mic"));
    label(mic, listening ? strings.stop : strings.speak);
    // Not `disabled`, which would drop keyboard focus as soon as the learner stops recording.
    mic.setAttribute("aria-disabled", String(isBusy()));
    doing.textContent = listening ? strings.listening : (strings.busy[activity] ?? "");
    speakingText.textContent = strings.speaking;
    label(hush, strings.hush);
    input.placeholder = lesson?.answered ? strings.askMore : strings.placeholder;
    input.setAttribute("aria-label", input.placeholder);
    submit.setAttribute("aria-label", strings.send);

    if (listening && previous !== "listening") startClock();
    if (!listening) clearInterval(clock);
    if (typing && activity === "idle" && previous !== "idle") {
      typing = false;
      // Only if the learner has not moved somewhere else in the meantime.
      if (document.activeElement === document.body) (dock.hidden ? followUpKey : input).focus({ preventScroll: true });
    }
    if (lesson?.id !== lessonId) input.value = "";
    lessonId = lesson?.id;
  }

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
      if (!on && speaking.contains(document.activeElement)) mic.focus();
      resize(() => (speaking.hidden = !on));
    };
    next.addEventListener("playing", show(true));
    for (const end of ["pause", "ended", "error"]) next.addEventListener(end, show(false));
    // Refused when the learner has not touched the panel yet; the text is on screen anyway.
    void next.play().catch(show(false));
  }

  function stop(): void {
    playing?.pause();
  }

  return { elements: [speaking, dock, followUpKey], update, showLevel, play, stop, focus: () => input.focus({ preventScroll: true }) };
}
