import { describe, expect, it } from "vitest";
import { nextRecall, progressList, readTopics, recordPick } from "../src/core/learned-topics";
import { advance } from "../src/core/progress";

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n));
const quiz = { question: "क्या मिलेगा?", options: ["एक", "दो"], correct: 1, reason: "दो बार चला।" };
const [topic] = recordPick([], "Loops", "hindi", quiz, true, false, day(0));

describe("saved topics", () => {
  it("shows a matching code concept once without changing its own progress", () => {
    const code = advance({}, "loops", "LOOPS", "met", day(0));
    expect(progressList(code, [topic!])).toEqual([{ title: "LOOPS", status: "understood" }]);
    expect(progressList(code, [])).toEqual([{ title: "LOOPS", status: "met" }]);
  });

  it("projects only the fields needed for recall, including on a new save", () => {
    const extra = { conversation: "private", picked: 0, id: "old" };
    const extended = { ...quiz, ...extra };
    const stored = { ...topic, ...extra, quiz: extended, recall: { ...topic!.recall, ...extra } };
    expect(readTopics([stored])).toStrictEqual([topic]);
    expect(recordPick([], "Loops", "hindi", extended, true, false, day(0))).toStrictEqual([topic]);
    expect(topic!.quiz).toStrictEqual(quiz);
  });

  it("accepts expanded localized text and skips damaged and old entries independently", () => {
    const localized = { ...topic, quiz: { ...quiz, reason: quiz.reason.repeat(40) } };
    const broken = [
      { title: " " }, { language: "other" }, { status: "practised" }, { at: "yesterday" },
      { recall: undefined }, { recall: { at: "bad", step: 0 } },
      ...[-1, 0.5, 5, "1"].map((step) => ({ recall: { at: day(0).toISOString(), step } })),
      ...[{ question: "" }, { reason: 1 }, { options: ["a"] }, { options: ["a", " A "] },
        { options: [null, "b"] }, { options: ["a", "b", "c", "d"] }, { correct: 2 }, { correct: 0.5 },
      ].map((fields) => ({ quiz: { ...quiz, ...fields } })),
    ];
    expect(readTopics({})).toEqual([]);
    expect(readTopics([null, {}, ...broken.map((fields) => ({ ...topic, ...fields })), localized])).toEqual([localized]);
  });

  it("keeps the 100 most recently answered distinct titles even when stored out of order", () => {
    const entries = Array.from({ length: 101 }, (_, i) => ({
      ...topic, title: "Topic " + i, recall: { at: day(i).toISOString(), step: 1 },
    }));
    const saved = readTopics([...entries, { ...entries[0], title: " TOPIC 100 ", recall: { at: day(102).toISOString(), step: 2 } }]);
    expect(saved).toHaveLength(100);
    expect(saved[0]?.title).toBe("TOPIC 100");
    expect(saved.at(-1)?.title).toBe("Topic 1");
    const updated = recordPick(saved, "topic 1", "hindi", quiz, true, true, day(103));
    expect(updated).toHaveLength(100);
    expect(updated[0]).toMatchObject({ title: "topic 1", recall: { step: 2 } });
  });
});

describe("topic recall", () => {
  it("retries a miss tomorrow, advances on success and keeps understanding after a miss", () => {
    let topics = recordPick([], "Loops", "hindi", quiz, false, false, day(0));
    expect(topics[0]).toMatchObject({ status: "met", recall: { step: 0 } });
    expect(nextRecall({}, topics, day(0))).toBeUndefined();
    expect(nextRecall({}, topics, day(1))).toEqual({ kind: "topic", topic: topics[0] });
    for (const [i, step] of [1, 2, 3, 4, 4, 0].entries()) {
      topics = recordPick(topics, "loops", "hindi", quiz, !!step, true, day(i + 1));
      expect(topics).toHaveLength(1);
      expect(topics[0]).toMatchObject({ status: "understood", at: day(1).toISOString(), recall: { step } });
    }
  });

  it("starts a fresh quiz at step one and compares due dates across both schedules", () => {
    expect(topic).toMatchObject({ status: "understood", recall: { step: 1 } });
    const code = advance({}, "n-plus-one", "N+1", "understood", day(1));
    const topics = recordPick([], "Loops", "hindi", quiz, false, false, day(2));
    expect(nextRecall(code, topics, day(2))).toBeUndefined();
    expect(nextRecall(code, topics, day(9))).toEqual({ kind: "topic", topic: topics[0] });
    const later = recordPick(topics, "Loops", "hindi", quiz, true, true, day(3));
    expect(nextRecall(code, later, day(9))).toEqual({ kind: "code", id: "n-plus-one" });
  });
});
