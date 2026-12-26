import { expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

it("reports the backlog without needing T3 or Git", () => {
  const stories = JSON.parse(readFileSync("ralph/prd.json", "utf8"));
  const result = spawnSync(process.execPath, ["scripts/ralph.mjs"], { encoding: "utf8", env: { PATH: "" } });
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(`${stories.filter(s => s.passes).length}/${stories.length} complete`);
  for (const story of stories.filter(s => !s.passes)) expect(result.stdout).toContain(story.id);
});

it("rejects the old thread-launching command", () => {
  const result = spawnSync(process.execPath, ["scripts/ralph.mjs", "--run", "2"], { encoding: "utf8", env: { PATH: "" } });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("No agents started");
});
