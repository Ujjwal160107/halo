import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { simulate } from "../src/core/simulate";

const simulateOrders = (source: string) => simulate("orders", source);
const simulateStock = (source: string) => simulate("stock", source);

const solution = `
import { db } from "../lib/db";
export async function getRecentOrders(limit: number = 100) {
  const orders = await db.order.findMany({take: limit});
  const customers = await db.customer.findMany({where: {id: {in: orders.map(o => o.customerId)}}});
  const names = new Map(customers.map(c => [c.id, c.name]));
  return orders.map(o => ({...o, customer: names.get(o.customerId)}));
}`;

it("checks repeated buyers and order identity at two sizes", async () => {
  expect(await simulateOrders(solution)).toBe("passed");
  expect(await simulateOrders(solution.replace("names.get(o.customerId)", "names.get(o.id)"))).toBe("incorrect");
  expect(await simulateOrders(solution.replace("take: limit", "take: 100"))).toBe("incorrect");
});

it("rejects empty results, extra queries and host API access", async () => {
  expect(await simulateOrders(solution.replace("return orders.map", "return []; orders.map"))).toBe("incorrect");
  expect(await simulateOrders(solution.replace("return orders.map", "await db.order.findMany(); return orders.map"))).toBe("incorrect");
  expect(await simulateOrders(solution.replace("return orders.map", "process.exit(); return orders.map"))).toBe("unsupported");
});

const checkout = readFileSync(new URL("../examples/chai-store/src/services/stock.ts", import.meta.url), "utf8");
const buy = (body: string) => checkout.slice(0, checkout.indexOf("export async function")) +
  `export async function buyLastItem(id: number) {\n${body}\n}`;
const update = "const result = await db.product.updateMany({ where: { id, stock: { gt: 0 } }, data: { stock: { decrement: 1 } } });";

it.each([
  ["direct result", `${update} return result.count === 1;`],
  ["early return", `${update} if (result.count === 0) return false; return true;`],
  ["read before the guarded write", `const p = await db.product.findUnique({ where: { id } }); if (!p) return false; ${update} return result.count > 0;`],
])("accepts a correct purchase: %s", async (_, body) => {
  expect(await simulateStock(buy(body))).toBe("passed");
});

it.each([
  ["the original stale write", checkout],
  ["success without checking the count", buy(`${update} return true;`)],
  ["inverted confirmation", buy(`${update} return result.count === 0;`)],
  ["no guard", buy(update.replace(", stock: { gt: 0 }", "") + " return result.count === 1;")],
  ["guard that allows zero", buy(update.replace("gt: 0", "gt: -1") + " return result.count === 1;")],
  ["two items for one buyer", buy(update.replace("decrement: 1", "decrement: 2") + " return result.count === 1;")],
  ["wrong product", buy(update.replace("{ id, stock", "{ id: 1, stock") + " return result.count === 1;")],
  ["deleted purchase", buy("return false;")],
  ["empty function", buy("")],
])("rejects %s", async (_, source) => {
  expect(await simulateStock(source)).toBe("incorrect");
});

it.each([
  ["renamed function", buy(update).replace("buyLastItem", "buy")],
  ["other database methods", buy("return db.$transaction(() => true);")],
  ["other conditions", buy(update.replace("gt: 0", "gte: 1") + " return result.count === 1;")],
  ["Node access", buy("process.exit();")],
  ["endless loop", buy("while (true) {}")],
  ["never settles", buy("await new Promise(() => {}); return true;")],
  ["broken syntax", buy("return (")],
])("does not judge %s", async (_, source) => {
  expect(await simulateStock(source)).toBe("unsupported");
});
