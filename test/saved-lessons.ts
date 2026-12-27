import type { LiveLessons } from "../src/app/live-lessons";
import { lessonFor } from "../src/core/registry";

/** Every lesson is already saved, with the built-in words. For tests that are not about writing lessons. */
export const savedLessons: Pick<LiveLessons, "saved" | "prepare" | "ahead" | "retry" | "drop"> = {
  saved: (finding, language) => lessonFor(finding, language),
  prepare: (finding, { language }) => ({ ready: { words: lessonFor(finding, language) } }),
  ahead: () => {},
  retry: () => {},
  drop: () => {},
};
