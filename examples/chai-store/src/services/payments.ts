import { gateway } from "../lib/gateway";

export async function chargeCustomer(orderId: string, amount: number) {
  try {
    await gateway.charge({ orderId, amount });
  } catch (error) {}

  return { orderId, status: "paid" };
}
