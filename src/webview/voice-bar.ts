import type { Activity, FromView, ViewState } from "../shared/view";
import { h, icon, iconButton } from "./dom";
import type { FocusName } from "./focus";
import { canRecord, createMic, credit, nameControl } from "./mic";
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

  const mic = createMic("mic", () => send({ type: "mic" }), true);
  const input = h("input", { type: "text", autocomplete: "off", maxlength: 1000, "data-focus": "answer" }) as HTMLInputElement;
  const submit = h("button", { type: "submit", class: "send" }, icon("send"));
  const followUpKey = h("button", { class: "link", "data-focus": "follow-up-key", onclick: () => send({ type: "addKey" }) });
  const dock = h("form", { class: "dock", onsubmit: answer }, mic.button, mic.panel, input, submit);

  // Shown while Halo talks. The text field stays, because the learner may already be replying.
  const playbackError = h("p", { role: "alert", class: "notice", hidden: true });
  let errorMessage = "";
  const speakingText = h("span");
  const hush = iconButton("stop", "", stop);
  const speaking = h("div", { class: "speaking", hidden: true }, icon("sound"), speakingText, credit(), hush);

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
    activity = next;
    const recording = activity === "opening" || activity === "listening";

    // The first answer works locally. Asking another question requires Sarvam. A recording can always be stopped.
    const needsKey = !!lesson?.answered && !hasKey && !recording;
    followUpKey.hidden = !needsKey;
    followUpKey.textContent = strings.followUpKey;
    dock.hidden = !lesson || needsKey;
    mic.button.hidden = !recording && !canRecord({ hasKey, recordingSupported });
    dock.dataset.activity = activity;
    mic.update(activity, strings);
    speakingText.textContent = strings.speaking;
    nameControl(hush, strings.hush);
    input.placeholder = lesson?.answered ? strings.askMore : strings.placeholder;
    input.setAttribute("aria-label", input.placeholder);
    submit.setAttribute("aria-label", strings.send);

    if (lesson?.id !== lessonId) input.value = "";
    lessonId = lesson?.id;
  }

  const field = () => (dock.hidden ? followUpKey : input);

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

  return { elements: [playbackError, speaking, dock, followUpKey], update, showLevel: mic.showLevel, play, stop, field };
}
