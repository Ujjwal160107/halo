import { db } from "../lib/db";
import type { OrderRow } from "../types";

// Latest orders, each with its customer name
export async function getRecentOrders(limit = 100) {
  const orders = await db.order.findMany({
    take: limit,
    orderBy: { createdAt: "desc" },
  });

  const rows: OrderRow[] = [];

  for (const order of orders) {
    const customer = await db.customer.findUnique({
      where: { id: order.customerId },
    });
    rows.push({ ...order, customer: customer?.name });
  }

  return rows;
}
