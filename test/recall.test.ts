import { describe, expect, it } from "vitest";
import { gradeLocally } from "../src/core/grade";
import { advance, type Progress } from "../src/core/progress";
import { dueRecall, recalled } from "../src/core/recall";
import { hasSample, sampleFinding } from "../src/core/recall-samples";
import { CONCEPTS } from "../src/core/registry";

const START = new Date("2026-12-26T09:00:00Z");
const after = (days: number, from = START) => new Date(from.getTime() + days * 86_400_000);
const learned = advance({}, "n-plus-one", "N+1 query", "understood", START);

/** Whole days from `from` until the concept is due again. */
function wait(progress: Progress, from: Date): number {
  for (let days = 0; days < 100; days++) if (dueRecall(progress, after(days, from))) return days;
  throw new Error("Never due");
}

describe("when a concept comes back", () => {
  it("waits for the first interval", () => {
    expect(dueRecall(learned, new Date(after(3).getTime() - 1))).toBeUndefined();
    expect(dueRecall(learned, after(3))).toBe("n-plus-one");
  });

  it("waits longer after each good recall, up to a limit", () => {
    let progress = learned;
    let now = after(3);
    const waits = [];
    for (let i = 0; i < 5; i++) {
      progress = recalled(progress, "n-plus-one", "correct", now);
      waits.push(wait(progress, now));
      now = after(waits.at(-1)!, now);
    }
    expect(waits).toEqual([7, 21, 60, 60, 60]);
  });

  it.each(["partial", "incorrect", "unsure"] as const)("comes back the next day after a poor recall (%s)", (verdict) => {
    const good = recalled(learned, "n-plus-one", "correct", after(3));
    expect(wait(recalled(good, "n-plus-one", verdict, after(10)), after(10))).toBe(1);
  });

  it("keeps the same wait when nobody could grade the answer", () => {
    const good = recalled(learned, "n-plus-one", "correct", after(3));
    expect(wait(recalled(good, "n-plus-one", "ungraded", after(10)), after(10))).toBe(7);
  });

  it("never lowers the status, and keeps the schedule when the status rises", () => {
    const poor = recalled(learned, "n-plus-one", "incorrect", after(3));
    expect(poor["n-plus-one"]).toMatchObject({ status: "understood", at: START.toISOString() });
    const practised = advance(poor, "n-plus-one", "N+1 query", "practised", after(3));
    expect(practised["n-plus-one"]!.status).toBe("practised");
    expect(wait(practised, after(3))).toBe(1);
  });

  it("offers the one that has waited longest", () => {
    const both = advance(learned, "sql-injection", "SQL injection", "practised", after(-1));
    expect(dueRecall(both, after(2))).toBe("sql-injection");
    expect(dueRecall(both, after(9))).toBe("sql-injection");
  });

  it("offers only concepts the learner has understood and Halo has a sample for", () => {
    expect(dueRecall(advance({}, "n-plus-one", "N+1 query", "met", START), after(99))).toBeUndefined();
    expect(dueRecall(advance({}, "written:stale-cache", "Stale cache", "understood", START), after(99))).toBeUndefined();
  });
});

describe("the samples", () => {
  it.each(CONCEPTS.map((concept) => [concept.id, concept] as const))("%s makes a lesson in every language", (id, concept) => {
    expect(hasSample(id)).toBe(true);
    const finding = sampleFinding(id);
    for (const language of ["hinglish", "hindi", "english"] as const) {
      const lesson = concept.lesson(finding, language);
      expect(lesson.question.text).not.toMatch(/undefined/);
      if (lesson.numeric) expect(gradeLocally(String(lesson.numeric.answer), lesson)).toBe("correct");
    }
  });
});
