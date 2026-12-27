/** Finds the control with this `data-focus` name that is on screen. */
export const find = (name: string) => [...document.querySelectorAll<HTMLElement>(`[data-focus="${name}"]`)].find((control) => control.offsetParent);

/**
 * Keeps the learner's place while the panel is redrawn. The only code that moves focus after a redraw.
 * `next` says where to go once a control is gone. Undefined means not yet: the next redraw asks again.
 */
export function createFocusKeeper(next: (gone: string, sameLesson: boolean) => HTMLElement | undefined) {
  /** The control the learner was on, and the lesson it belonged to. Outlives the control. */
  let place: { name: string; lesson?: string } | undefined;
  let lesson: string | undefined;

  /** Never takes focus from where the learner has moved, or from the editor. */
  function restore(): void {
    if (!place || document.activeElement !== document.body || !document.hasFocus()) return;
    const sameLesson = place.lesson === lesson;
    const control = find(place.name);
    // "Skip" on a new lesson is not the button they pressed on the last one.
    if (control && (sameLesson || place.name !== "next")) control.focus({ preventScroll: true });
    else next(place.name, sameLesson)?.focus();
  }

  // The learner may be in the editor when a control goes. Their place waits for them.
  window.addEventListener("focus", restore);
  document.addEventListener("pointerdown", () => (place = undefined));

  return {
    /** Redraws the panel for a lesson, or for none, and puts the learner back. */
    redraw(nextLesson: string | undefined, draw: () => void): void {
      const active = document.activeElement as HTMLElement | null;
      if (active && active !== document.body) place = active.dataset.focus ? { name: active.dataset.focus, lesson } : undefined;
      draw();
      lesson = nextLesson;
      restore();
    },
  };
}
