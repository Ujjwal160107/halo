/** Guest script. `create(db)` returns the learner's function. Resolves to true when it did the job. */
export const ordersScenario = `
  const orders = Array.from({length: 100}, (_, i) => ({id: i + 1, customerId: (i * 7) % 13 + 1}));
  const customers = Array.from({length: 13}, (_, i) => ({id: i + 1, name: 'Buyer ' + (i + 1)}));
  let calls = 0;
  const db = {
    order: { async findMany({take = 100} = {}) {
      calls++;
      return orders.slice(0, take).map(o => ({...o}));
    }},
    customer: {
      async findUnique({where}) { calls++; return customers.find(c => c.id === where.id); },
      async findMany({where} = {}) {
        calls++;
        return customers.filter(c => !where || where.id.in.includes(c.id)).map(c => ({...c}));
      }
    }
  };
  const run = create(db);
  for (const limit of [10, 100]) {
    calls = 0;
    const rows = await run(limit);
    if (calls !== 2 || !Array.isArray(rows) || rows.length !== limit) return false;
    for (let i = 0; i < limit; i++) {
      const o = orders[i], row = rows[i];
      if (row?.id !== o.id || row.customerId !== o.customerId || row.customer !== 'Buyer ' + o.customerId) return false;
    }
  }
  return true;
`;
