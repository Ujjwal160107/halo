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

it.each([
  ["A", "B"],
  ["B", "A"],
])("atomically sells the last item to %s before %s checks stock", (first, second) => {
  expect(simulateLastItem(1, [first, second], "atomic")).toEqual({
    stock: 0,
    confirmed: [first],
    oversold: false,
    events: [
      { type: "read", buyer: first, stock: 1 },
      { type: "write", buyer: first, stock: 0 },
      { type: "confirm", buyer: first },
      { type: "read", buyer: second, stock: 0 },
    ],
  });
});

it("keeps every atomic stock observation nonnegative under excess demand", () => {
  const result = simulateLastItem(2, ["A", "B", "C", "D"], "atomic");
  expect(result.confirmed).toEqual(["A", "B"]);
  expect(result.stock).toBe(0);
  for (const event of result.events) {
    if ("stock" in event) expect(event.stock).toBeGreaterThanOrEqual(0);
  }
});

it("only reads when atomic checkout starts empty", () => {
  expect(simulateLastItem(0, ["A", "B"], "atomic")).toEqual({
    stock: 0,
    confirmed: [],
    oversold: false,
    events: [
      { type: "read", buyer: "A", stock: 0 },
      { type: "read", buyer: "B", stock: 0 },
    ],
  });
});
