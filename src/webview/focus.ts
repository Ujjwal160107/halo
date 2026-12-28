export type TopicControl =
  | "toggle" | "refresh" | "switcher" | "retry" | "key" | "connect" | "connect-codex" | `topic-${number}`
  | "enable-topics" | "finding-key" | "finding-retry"
  | "quiz" | "question" | "mic" | "send" | "study-key" | `hear-${number}` | `option-${number}`;

/** Every control that keeps focus across a redraw. A name used twice is one control in two places. */
export type FocusName =
  | "language" | "sound" | "key" | "notice-key" | "follow-up-key" | "key-shares"
  | "example" | "race" | "open-folder" | "recall" | `recall-option-${number}`
  | "code" | "hear" | "answer" | "mic" | "reveal" | "sandbox" | "next"
  | `size-${number}` | `race-${"unsafe" | "atomic"}`
  | `chat-${TopicControl}`;

/** Finds the control with this name that is on screen. */
export const find = (name: FocusName) => [...document.querySelectorAll<HTMLElement>(`[data-focus="${name}"]`)].find((control) => control.offsetParent);

/**
 * Keeps the learner's place while the panel changes. The only code that moves focus once a control is gone.
 * `next` says where they go from a control they were on. Undefined means not yet: the next redraw asks again.
 */
export function createFocusKeeper(next: (name: FocusName, sameLesson: boolean) => HTMLElement | undefined) {
  /** The control the learner was on, and the lesson it belonged to. Outlives the control. */
  let place: { name: FocusName; lesson?: string } | undefined;
  let lesson: string | undefined;

  /** Never takes focus from where the learner has moved, or from the editor. */
  function restore(): void {
    if (!place || document.activeElement !== document.body || !document.hasFocus()) return;
    const control = next(place.name, place.lesson === lesson);
    // The same control is where they left it. A different one may be out of view.
    control?.focus({ preventScroll: control.dataset.focus === place.name });
  }

  // The learner may be in the editor when a control goes. Their place waits for them.
  window.addEventListener("focus", restore);
  document.addEventListener("pointerdown", () => (place = undefined));

  return {
    /** Redraws the panel for a lesson, or for none, and puts the learner back. */
    redraw(nextLesson: string | undefined, draw: () => void): void {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body) place = active.dataset.focus ? { name: active.dataset.focus as FocusName, lesson } : undefined;
      draw();
      lesson = nextLesson;
      restore();
    },
    /** Puts the learner on a control, or on what replaces it, once the one they were on is gone. */
    moveTo(name: FocusName): void {
      place = { name, lesson };
      restore();
    },
  };
}
