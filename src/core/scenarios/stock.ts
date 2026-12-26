/**
 * Guest script. Buyers start together, so all their reads finish before any write. That is the
 * order that oversells. Each write is applied at once, as a database does for a single statement.
 * Undeclared arguments throw, which reports the copy as unsupported.
 */
export const stockScenario = `
  const only = (object, ...names) => {
    if (!Object.keys(object).every(name => names.includes(name))) throw new Error('Unsupported argument');
  };
  const number = value => {
    if (typeof value !== 'number') throw new Error('Unsupported value');
    return value;
  };
  for (const [id, initial, buyers] of [[7, 1, 1], [11, 1, 2], [13, 0, 2], [23, 2, 2], [41, 2, 3], [53, 5, 2]]) {
    let stock = initial;
    const outcomes = await Promise.all(Array.from({length: buyers}, async () => {
      let writes = 0;
      const product = {
        async findUnique({where}) {
          only(where, 'id');
          return where.id === id ? {stock} : null;
        },
        async update({where, data}) {
          only(where, 'id');
          only(data, 'stock');
          if (where.id !== id) throw new Error('Record not found');
          stock = number(data.stock);
          writes++;
        },
        async updateMany({where, data}) {
          only(where, 'id', 'stock');
          only(data, 'stock');
          only(data.stock, 'decrement');
          if (where.stock) only(where.stock, 'gt');
          if (where.id !== id || (where.stock && !(stock > number(where.stock.gt)))) return {count: 0};
          stock -= number(data.stock.decrement);
          writes++;
          return {count: 1};
        }
      };
      const confirmed = await create({product})(id);
      return {confirmed, honest: confirmed === (writes === 1) && writes <= 1};
    }));
    const sold = outcomes.filter(outcome => outcome.confirmed).length;
    if (!outcomes.every(outcome => outcome.honest) || sold !== Math.min(initial, buyers) || stock !== initial - sold) return false;
  }
  return true;
`;
