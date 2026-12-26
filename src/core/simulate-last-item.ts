export type PurchaseEvent =
  | { type: "read" | "write"; buyer: string; stock: number }
  | { type: "confirm"; buyer: string };

/** Unsafe checkout schedule: every buyer reads before anyone writes. */
export function simulateLastItem(initialStock = 1, buyers: readonly string[] = ["A", "B"]) {
  let stock = initialStock;
  const events: PurchaseEvent[] = [];
  const confirmed: string[] = [];
  const attempts = buyers.map((buyer) => {
    events.push({ type: "read", buyer, stock });
    return { buyer, observed: stock };
  });

  for (const { buyer, observed } of attempts) {
    if (observed <= 0) continue;
    // A stale write can leave stock at zero even after two successful purchases.
    stock = observed - 1;
    events.push({ type: "write", buyer, stock });
    confirmed.push(buyer);
    events.push({ type: "confirm", buyer });
  }

  return { stock, confirmed, oversold: confirmed.length > initialStock, events };
}
