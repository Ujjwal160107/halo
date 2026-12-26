import { describe, expect, it } from "vitest";
import { checkFix, detect, lessonFor } from "../src/core/registry";

/** A hand-written retry loop around `call`. `before` runs once, `inside` runs on every attempt. */
const loop = (call: string, { before = "", inside = "", end = "return payment;", caught = "if (attempt === 2) throw error;" } = {}) => `
export async function pay(order) {
  ${before}
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      ${inside}
      const payment = await ${call};
      ${end}
    } catch (error) {
      ${caught}
    }
  }
}`;
const create = (options = "", target = "stripe.paymentIntents") => `${target}.create({ amount: order.total, currency: "inr" }${options && `, ${options}`})`;
const find = (code: string) => detect(code, "pay.ts")!.filter((f) => f.conceptId === "missing-idempotency");
const stable = "{ idempotencyKey: `order-${order.id}` }";

describe("reports a payment that a retry can repeat", () => {
  it.each([
    ["no options", loop(create()), "missing"],
    ["options without a key", loop(create("{ stripeAccount: shop }")), "missing"],
    ["charges on a class member", loop(create("", "this.stripe.charges")), "missing"],
    ["break after success", loop(create(), { end: "break;" }), "missing"],
    ["while loop", loop(create(), { caught: "await sleep(100);" }).replace(/for \(.*\) \{/, "while (true) {"), "missing"],
    ["retry helper", `const pay = (order) => pRetry(() => ${create()}, { retries: 3 });`, "missing"],
    ["new random key inline", loop(create("{ idempotencyKey: randomUUID() }")), "changing"],
    ["new key made inside the attempt", loop(create("{ idempotencyKey: key }"), { inside: "const key = crypto.randomUUID();" }), "changing"],
    ["key with the attempt number", loop(create("{ idempotencyKey: `${order.id}-${attempt}` }")), "changing"],
    ["key with the time", loop(create("{ idempotencyKey: order.id + Date.now() }")), "changing"],
    ["attempt number held in a variable", loop(create("{ idempotencyKey: key }"), { inside: "const key = `${order.id}-${attempt}`;" }), "changing"],
    ["random part held in two variables", loop(create("{ idempotencyKey: key }"), { inside: "const id = randomUUID(); const key = `${order.id}-${id}`;" }), "changing"],
    ["outer variable set on each attempt", loop(create("{ idempotencyKey: key }"), { before: "let key;", inside: "key = randomUUID();" }), "changing"],
    ["random key in a helper", `const pay = (order) => withRetry(async () => { return await ${create("{ idempotencyKey: randomUUID() }")}; }, 3);`, "changing"],
    ["key set to undefined", loop(create("{ idempotencyKey: undefined }")), "missing"],
    ["log, wait and count in the catch", loop(create(), { caught: "console.warn(error); if (attempt >= 2) throw error; await sleep(100 * attempt);" }), "missing"],
  ])("%s", (_, code, key) => {
    expect(find(code)).toMatchObject([{ scopeName: "pay", detail: { key } }]);
  });
});

describe("stays quiet", () => {
  it.each([
    ["key from the order", loop(create(stable))],
    ["key made before the loop", loop(create("{ idempotencyKey: key }"), { before: "const key = randomUUID();" })],
    ["key saved on a field called attempt", loop(create("{ idempotencyKey: order.attempt }"))],
    ["options built elsewhere", loop(create("options"))],
    ["options with a spread", loop(create("{ ...options }"))],
    ["spread arguments", loop("stripe.charges.create(...args)")],
    ["no retry", `async function pay(order) { return await ${create()}; }`],
    ["one payment per order", `async function pay(orders) { for (const order of orders) { try { await ${create()}; break; } catch (e) { log(e); } } }`],
    ["indexed list", loop(create()).replace("attempt < 3", "attempt < orders.length")],
    ["catch that gives up", loop(create(), { caught: "throw error;" })],
    ["loop that goes on after success", loop(create(), { end: "log(payment);" })],
    ["failure that skips the catch", loop(create()).replace("const payment = await", "return")],
    ["another Stripe object", loop(create("", "stripe.customers"))],
    ["another service", loop(create("", "db.charges"))],
    ["key for the day", loop(create("{ idempotencyKey: `${order.id}-${new Date().toISOString().slice(0, 10)}` }"))],
    ["key made once inside the loop", loop(create("{ idempotencyKey: (key ??= randomUUID()) }"), { before: "let key;" })],
    ["key made only when absent", loop(create("{ idempotencyKey: key }"), { before: "let key;", inside: "if (!key) key = randomUUID();" })],
    ["saved key first", loop(create("{ idempotencyKey: order.key ?? randomUUID() }"))],
    ["key from the helper", `const pay = (order) => withRetry((idempotencyKey) => ${create("{ idempotencyKey }")});`],
    ["shadowed name", loop(create("{ idempotencyKey: key }"), { before: "const key = order.id; [1].map(() => { const key = Date.now(); return key; });" })],
    ["retry for rate limits only", loop(create(), { caught: 'if (error.type !== "StripeRateLimitError") throw error;' })],
    ["catch that looks for the payment", loop(create(), { caught: "const old = await findPayment(order.id); if (old) return old;" })],
    ["catch where every branch throws", loop(create(), { caught: "if (attempt === 2) { throw error; } else { throw new Error(); }" })],
    ["loop that ends after the try", loop(create(), { caught: "log(error);" }).replace(/\}\n {2}\}\n\}$/, "}\n    break;\n  }\n}")],
    ["helper callback that swallows the error", `const pay = (order) => retry(async () => { try { return await ${create()}; } catch { return null; } });`],
    ["helper with retries off", `const pay = (order) => pRetry(() => ${create()}, { retries: 0 });`],
    ["helper with a filter", `const pay = (order) => pRetry(() => ${create()}, { shouldRetry });`],
    ["lookup before the payment", loop(create(), { inside: "const old = await findPayment(order.id); if (old) return old;" })],
    ["lookup in a helper", `const pay = (order) => retry(async () => { const old = await find(order); if (old) return old; return await ${create()}; });`],
    ["payment only when none is found", loop(`(old ?? ${create()})`, { inside: "const old = await find(order);" })],
    ["key added to the options", loop(create("options"), { before: "const options = {}; options.idempotencyKey = order.id;" })],
    ["key added when there is one", loop(create("options"), { before: "const options = {}; if (order.key) options.idempotencyKey = order.key;" })],
    ["key merged into the options", loop(create("options"), { before: "const options = {}; Object.assign(options, { idempotencyKey: order.id });" })],
    ["options replaced inside the loop", loop(create("options"), { before: "let options = { stripeAccount };", inside: "options = { stripeAccount, idempotencyKey: order.id };" })],
    ["random key in options made before the loop", loop(create("options"), { before: "const options = { idempotencyKey: randomUUID() };" })],
    ["project's own uuid of the order", loop(create("{ idempotencyKey: uuid(order.id) }"))],
    ["key made per job in a worker loop", `async function pay() { while (true) { const job = await next(); const key = randomUUID(); ${loop(create("{ idempotencyKey: key }")).match(/for[\s\S]*(?=\})/)![0]} } }`],
    ["another callback", `const pay = (order) => enqueue(() => ${create()});`],
  ])("%s", (_, code) => {
    expect(find(code)).toEqual([]);
  });
});

it("accepts one key shared by every attempt", () => {
  const finding = find(loop(create()))[0]!;
  expect(checkFix(loop(create(stable)), finding)).toBe("fixed");
  const viaKey = (before: string) => loop(create("{ idempotencyKey: key }"), { before });
  for (const code of [
    viaKey("const key = randomUUID();"),
    viaKey("const key = keyFor(order);"),
    viaKey("let key; key = randomUUID();"),
    viaKey("let key = null; key = randomUUID();"),
    loop(create("options"), { before: "const options = { idempotencyKey: order.id };" }),
    loop(create("{ idempotencyKey: order.id } as Stripe.RequestOptions")),
    loop(create('{ "idempotencyKey": order.id }')),
    loop(create("{ idempotencyKey: (key ??= randomUUID()) }"), { before: "let key;" }),
    viaKey("const key = randomUUID();") + "\nfunction other() { const key = 1; }",
  ]) expect(checkFix(code, finding)).toBe("fixed");
  expect(checkFix(loop(create("{ idempotencyKey: randomUUID() }")), finding)).toBe("still-there");
});

const filter = "if (!isNetworkError(error)) throw error;";
const batch = (before: string, key: string) =>
  `async function pay(orders) { ${before} for (const order of orders) { ${loop(create(`{ idempotencyKey: ${key} }`)).match(/for[\s\S]*(?=\})/)![0]} } }`;

it("accepts a stable key with an error filter, and one key per order in a batch", () => {
  const finding = find(loop(create()))[0]!;
  expect(checkFix(loop(create(stable), { caught: filter }), finding)).toBe("fixed");
  expect(checkFix(batch("", "order.id"), finding)).toBe("fixed");
  expect(checkFix(batch("const run = randomUUID();", "`${run}-${order.id}`"), finding)).toBe("fixed");
});

it.each([
  ["deleted payment", "export async function pay(order) {}"],
  ["retry removed but no key", `async function pay(order) { return await ${create()}; }`],
  ["variable that never gets a key", loop(create("{ idempotencyKey: key }"), { before: "let key = null;" }).replace(/for \(.*\) \{/, "{")],
  ["same key for every order", loop(create('{ idempotencyKey: "payment" }'))],
  ["same key in a variable", loop(create("{ idempotencyKey: key }"), { before: 'const key = "payment";' })],
  ["random key made once per process", "const key = randomUUID();" + loop(create("{ idempotencyKey: key }"))],
  ["key Halo cannot read", loop(create("{ idempotencyKey: keyFor(order) }"))],
  ["new key with an error filter", loop(create("{ idempotencyKey: key }"), { inside: "const key = randomUUID();", caught: filter })],
  ["attempt number with an error filter", loop(create("{ idempotencyKey: `${order.id}-${attempt}` }"), { caught: filter })],
  ["attempt number in a variable with an error filter", loop(create("{ idempotencyKey: key }"), { inside: "const key = `${order.id}-${attempt}`;", caught: filter })],
  ["attempt number from a list", loop(create("{ idempotencyKey: `${order.id}-${attempt}` }")).replace(/for \(.*\) \{/, "for (const attempt of [1, 2, 3]) {")],
  ["new key in a helper with a filter", `const pay = (order) => pRetry(() => { const key = randomUUID(); return ${create("{ idempotencyKey: key }")}; }, { shouldRetry });`],
  ["attempt number in a helper with a filter", `const pay = (order) => pRetry((n) => ${create("{ idempotencyKey: `${order.id}-${n}` }")}, { shouldRetry });`],
  ["new key written into the options", loop(create("options"), { before: "const options = {};", inside: "options.idempotencyKey = randomUUID();" })],
  ["new key written onto the order", loop(create("{ idempotencyKey: order.key }"), { inside: "order.key = randomUUID();" })],
  ["one random key for a batch", batch("const key = randomUUID();", "key")],
  ["one batch id for every order", batch("", "orders.id")],
  ["one key for mapped orders", `const pay = (orders) => { const key = randomUUID(); return orders.map((order) => pRetry(() => ${create("{ idempotencyKey: key }")})); };`],
  ["another function", loop(create(stable)).replace("function pay", "function other")],
])("does not accept %s", (_, code) => {
  expect(checkFix(code, find(loop(create()))[0]!)).toBe("removed");
});

it("teaches in both languages and says why the key fails", () => {
  const missing = find(loop(create()))[0]!;
  const changing = find(loop(create("{ idempotencyKey: randomUUID() }")))[0]!;
  expect(lessonFor(missing, "english").numeric?.answer).toBe(2);
  expect(lessonFor(missing, "english").question.text).toContain("payment intents");
  expect(lessonFor(missing, "english").explanation.text).not.toContain("key changes");
  expect(lessonFor(changing, "english").explanation.text).toContain("key changes");
  expect(lessonFor(changing, "hinglish").explanation.speech).toContain("बदल जाती");
});
