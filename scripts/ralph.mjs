import { readFileSync } from "node:fs";

const stories = JSON.parse(readFileSync(new URL("../ralph/prd.json", import.meta.url), "utf8"));
const pending = stories.filter(story => !story.passes);
console.log(`Ralph · ${stories.length - pending.length}/${stories.length} complete`);
for (const story of pending) console.log(story.id, story.title);
if (!pending.length) console.log("Backlog complete.");
console.log("Status only. To run stories, ask in the current T3 conversation: Run Ralph for the next story here.");
if (process.argv.includes("--run")) {
  console.error("Terminal execution disabled to prevent separate T3 threads. No agents started.");
  process.exitCode = 1;
}
