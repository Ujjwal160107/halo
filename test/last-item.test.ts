import { expect, it } from "vitest";
import { simulateLastItem } from "../src/core/simulate-last-item";

it("confirms the last item twice when both buyers read before either writes", () => {
  expect(simulateLastItem()).toEqual({
    stock: 0,
    confirmed: ["A", "B"],
    oversold: true,
    events: [
      { type: "read", buyer: "A", stock: 1 },
      { type: "read", buyer: "B", stock: 1 },
      { type: "write", buyer: "A", stock: 0 },
      { type: "confirm", buyer: "A" },
      { type: "write", buyer: "B", stock: 0 },
      { type: "confirm", buyer: "B" },
    ],
  });
});

it("sells the last item once to a single buyer", () => {
  expect(simulateLastItem(1, ["A"])).toEqual({
    stock: 0,
    confirmed: ["A"],
    oversold: false,
    events: [
      { type: "read", buyer: "A", stock: 1 },
      { type: "write", buyer: "A", stock: 0 },
      { type: "confirm", buyer: "A" },
    ],
  });
});

it("skips writes and confirmations when stock starts empty", () => {
  expect(simulateLastItem(0)).toEqual({
    stock: 0,
    confirmed: [],
    oversold: false,
    events: [
      { type: "read", buyer: "A", stock: 0 },
      { type: "read", buyer: "B", stock: 0 },
    ],
  });
});
