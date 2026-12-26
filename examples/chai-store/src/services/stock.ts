// Inventory API provided by the exercise.
declare const db: {
  product: {
    findUnique(args: { where: { id: number } }): Promise<{ stock: number } | null>;
    update(args: { where: { id: number }; data: { stock: number } }): Promise<void>;
    updateMany(args: {
      where: { id: number; stock: { gt: number } };
      data: { stock: { decrement: number } };
    }): Promise<{ count: number }>;
  };
};

// Two shoppers want the last packet of chai. Confirm only if this buyer got it.
export async function buyLastItem(id: number) {
  const product = await db.product.findUnique({ where: { id } });
  if (!product || product.stock <= 0) return false;
  await db.product.update({ where: { id }, data: { stock: product.stock - 1 } });
  return true;
}
