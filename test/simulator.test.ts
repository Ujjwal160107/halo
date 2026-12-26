import { expect, it } from "vitest";
import { simulateOrders } from "../src/core/simulate-orders";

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
