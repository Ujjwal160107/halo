import { simulateOrders } from "../core/simulate-orders";

process.once("message", async (source: string) => {
  const result = await simulateOrders(source).catch(() => "unsupported");
  process.send?.(result);
});
