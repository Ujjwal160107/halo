export type PurchaseEvent =
  | { type: "read" | "write"; buyer: string; stock: number }
  | { type: "confirm"; buyer: string };

/** Unsafe buyers read together. Atomic buyers check and decrement in one turn. */
export function simulateLastItem(
  initialStock = 1,
  buyers: readonly string[] = ["A", "B"],
  mode: "unsafe" | "atomic" = "unsafe",
) {
  let stock = initialStock;
  const events: PurchaseEvent[] = [];
  const confirmed: string[] = [];
  function read(buyer: string) {
    events.push({ type: "read", buyer, stock });
    return stock;
  }

  const snapshots = mode === "unsafe" ? buyers.map(read) : undefined;
  for (const [index, buyer] of buyers.entries()) {
    const observed = snapshots?.[index] ?? read(buyer);
    if (observed <= 0) continue;
    // A stale write can leave stock at zero even after two successful purchases.
    stock = observed - 1;
    events.push({ type: "write", buyer, stock });
    confirmed.push(buyer);
    events.push({ type: "confirm", buyer });
  }

  return { stock, confirmed, oversold: confirmed.length > initialStock, events };
}
