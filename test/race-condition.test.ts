import { expect, it } from "vitest";
import { checkFix, detect, lessonFor } from "../src/core/registry";

const source = `async function buyLastItem(id) {
  const product = await db.product.findUnique({ where: { id } });
  if (!product || product.stock <= 0) return false;
  await db.product.update({ where: { id }, data: { stock: product.stock - 1 } });
  return true;
}`;
const fixed = `async function buyLastItem(id) {
  const result = await db.product.updateMany({
    where: { id, stock: { gt: 0 } },
    data: { stock: { decrement: 1 } }
  });
  return result.count === 1;
}`;
const finding = detect(source, "a.js")![0]!;

it("identifies the stale stock write in both JavaScript and TypeScript", () => {
  expect(finding).toMatchObject({ conceptId: "race-condition", scopeName: "buyLastItem", focus: {line: 4} });
  expect(detect(source.replace("(id)", "(id: number)"), "a.ts")![0]?.conceptId).toBe(finding.conceptId);
  expect(lessonFor(finding, "english").numeric?.answer).toBe(2);
  expect(lessonFor(finding, "hinglish").question.speech).toContain("दोनों");
});

it.each([
  source.replace("db.product.update", "db.inventory.update"),
  source.replace("{ id }, data", "{ id: other }, data"),
  source.replace("{ id }, data", "{ id, stock: product.stock }, data"),
  source.replace("product.stock -", "different.stock -"),
  fixed,
])("skips unrelated or conditional writes", code => {
  expect(detect(code, "a.ts")).toEqual([]);
});

it("requires the same target, positive guard, unit decrement and confirmation check", () => {
  expect(checkFix(source, finding)).toBe("still-there");
  expect(checkFix(fixed, finding)).toBe("fixed");
  for (const code of ["", fixed.replace("gt: 0", "gt: -1"), fixed.replace("decrement: 1", "decrement: 2"),
    fixed.replace("result.count === 1", "true"), fixed.replace("db.product", "db.inventory"), fixed.replace("buyLastItem", "other")]) {
    expect(checkFix(code, finding)).toBe("removed");
  }
});

it("does not infer record identity across a changed id", () => {
  for (const mutation of ["id = other;", "id++;"]) {
    expect(detect(source.replace("await db.product.update", mutation + " await db.product.update"), "a.js")).toEqual([]);
  }
});

it("rejects unreachable and incidental atomic writes", () => {
  for (const prefix of ["return true;", "await db.product.update({where:{id}, data:{stock:0}});"]) {
    expect(checkFix(fixed.replace("const result", prefix + " const result"), finding)).toBe("removed");
  }
  expect(checkFix(fixed.replace("const result", "if (false) { const result") + "}", finding)).toBe("removed");
});
