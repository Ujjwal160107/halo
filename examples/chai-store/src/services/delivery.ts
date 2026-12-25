export async function getDeliveryTimes(shops: { id: string }[]) {
  const times = [];
  for (const shop of shops) {
    const response = await fetch(`https://api.example.com/eta/${shop.id}`);
    times.push(await response.json());
  }
  return times;
}
