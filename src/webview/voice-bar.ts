import type { Activity, Clip, FromView, ViewState } from "../shared/view";
import { h, icon, iconButton } from "./dom";
import type { FocusName } from "./focus";
import { canRecord, createMic, credit, nameControl } from "./mic";
import { stringsFor } from "./strings";

export interface VoiceBar {
  /** The "Speaking…" row, then the dock. They stay in the page, so typing is never interrupted. */
  elements: HTMLElement[];
  update(state: ViewState): void;
  showLevel(level: number): void;
  play(clip: Clip): void;
  stop(): void;
  /** Where the learner carries on: the text field, or the way to unlock it. */
  field(): HTMLElement;
}

/** The mic, the text field and Halo's voice. `resize` wraps a change that takes space from the lesson above. `moveTo` puts focus on a control, or on what replaces it. */
export function createVoiceBar(send: (message: FromView) => void, resize: (change: () => void) => void, moveTo: (name: FocusName) => void): VoiceBar {
  let activity: Activity = "idle";
  let lessonId: string | undefined;
  /** The clip being heard, then those that follow it. */
  let clips: { part: number; audio: string }[] = [];
  /**
   * VS Code lets a sound start only within seconds of a click, and a lesson takes longer than that to write.
   * A player that was loaded during a click may play at any later time, so all clips share this one.
   */
  const player = new Audio();
  document.addEventListener("click", () => player.load(), { once: true, capture: true });
  /** Ends what the player reports about the clip before. */
  let listening = new AbortController();
  /** From the first clip to the end of the last, with any wait in between. */
  let talking = false;
  /** The topic voice they belong to, if any. */
  let voice: number | undefined;
  let moreToCome = false;

  const mic = createMic("mic", () => send({ type: "mic" }), true);
  const input = h("input", { type: "text", autocomplete: "off", maxlength: 1000, "data-focus": "answer" }) as HTMLInputElement;
  const submit = h("button", { type: "submit", class: "send" }, icon("send"));
  const followUpKey = h("button", { class: "link", "data-focus": "follow-up-key", onclick: () => send({ type: "addKey" }) });
  const dock = h("form", { class: "dock", onsubmit: answer }, mic.button, mic.panel, input, submit);

  // Shown while Halo talks. The text field stays, because the learner may already be replying.
  const playbackError = h("p", { role: "alert", class: "notice", hidden: true });
  let errorMessage = "";
  const speakingText = h("span");
  const hush = iconButton("stop", "", end);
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

  function play({ audio, voice: from, part = 0, more = false }: Clip): void {
    // The voice it belongs to was stopped or replaced.
    if (part > 0 && !(talking && from === voice)) return;
    if (part === 0) stop();
    talking = true;
    voice = from;
    moreToCome = more;
    if (audio) clips.push({ part, audio });
    if (clips.length === 0) stop();
    else if (audio && clips.length === 1) start(clips[0]!);
  }

  function start(clip: (typeof clips)[number]): void {
    const { part, audio } = clip;
    listening.abort();
    listening = new AbortController();
    const { signal } = listening;
    const on = (event: string, then: () => void, once = false) => player.addEventListener(event, then, { signal, once });
    const failed = () => {
      if (signal.aborted) return;
      end();
      playbackError.textContent = errorMessage;
      playbackError.hidden = false;
    };
    on("playing", () => show(true));
    on("playing", () => moreToCome && voice !== undefined && send({ type: "clipPlaying", voice, part }), true);
    // A clip that ends is paused first.
    on("pause", () => !player.ended && show(false));
    on("error", failed);
    on("ended", () => {
      clips.shift();
      if (clips[0]) start(clips[0]);
      else if (!moreToCome) stop();
    });
    player.src = `data:audio/wav;base64,${audio}`;
    void player.play().catch(failed);
  }

  function show(on: boolean): void {
    if (speaking.hidden === !on) return;
    // The stop button is about to go, whether it was pressed or the audio ran out.
    const leaving = !on && speaking.contains(document.activeElement);
    if (leaving) hush.blur();
    resize(() => (speaking.hidden = !on));
    if (leaving) moveTo("mic");
  }

  /** Stops here first, so the host has to be told. */
  function end(): void {
    stop();
    if (voice !== undefined) send({ type: "voiceStopped", voice });
  }

  function stop(): void {
    listening.abort();
    clips = [];
    talking = moreToCome = false;
    playbackError.hidden = true;
    show(false);
    player.pause();
  }

  return { elements: [playbackError, speaking, dock, followUpKey], update, showLevel: mic.showLevel, play, stop, field };
}
