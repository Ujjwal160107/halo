/** A topic lesson the way the thinking model returns it. */
export const lessonReply = (what: string) =>
  JSON.stringify({ what, why: "It is slow.", how: "Read it once.", practice: "Measure first.", tradeoff: "It can be old." });
/** The same lesson as the learner reads it. */
export const lessonShown = (what: string) =>
  `${what} It is slow.\n\nRead it once.\n\nBest practice: Measure first.\n\nTrade-off: It can be old.`;
