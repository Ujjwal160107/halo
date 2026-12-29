/** A topic lesson the way the thinking model returns it. */
export const lessonReply = (idea: string) =>
  JSON.stringify({ hook: "It is slow.", idea, tip: "Measure first." });
/** The same lesson as the learner reads it. */
export const lessonShown = (idea: string) =>
  `It is slow. ${idea}\n\nMeasure first.`;
