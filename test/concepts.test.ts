import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkFix, detect } from "../src/core/registry";
import { conceptById } from "../src/core/registry";
import type { Finding } from "../src/core/concept";

const example = (name: string) => readFileSync(new URL(`../examples/chai-store/src/services/${name}`, import.meta.url), "utf8");
const ids = (source: string, file = "a.ts") => detect(source, file)!.map((f) => f.conceptId);
const first = (source: string): Finding => detect(source, "a.ts")![0]!;

describe("chai-store example", () => {
  it("finds one concept in each service", () => {
    expect(ids(example("orders.ts"))).toEqual(["n-plus-one"]);
    expect(ids(example("customers.ts"))).toEqual(["sql-injection"]);
    expect(ids(example("delivery.ts"))).toEqual(["sequential-requests"]);
    expect(ids(example("payments.ts"))).toEqual(["swallowed-error"]);
  });

  it("matches the mockup: lines 6 and 14, 101 queries, goal 2", () => {
    const finding = first(example("orders.ts"));
    expect(finding.scopeName).toBe("getRecentOrders");
    expect(finding.calls).toEqual([
      { line: 6, label: "order", repeats: false },
      { line: 14, label: "customer", repeats: true },
    ]);
    const lesson = conceptById("n-plus-one").lesson(finding, "hinglish");
    expect(lesson.question.text).toBe("100 orders load karne par kitni queries chalengi?");
    expect(lesson.numeric).toEqual({ answer: 101, close: [100], units: ["query", "queries", "क्वेरी"] });
    expect(lesson.challenge!.title).toBe("Ab tum try karo: 101 ko 2 bana do.");
  });
});

describe("n-plus-one", () => {
  it.each([
    ["map callback", "async function f(xs){ return Promise.all(xs.map(async (x) => db.user.findUnique({ where: { id: x } }))) }"],
    ["model class", "async function f(ids){ for (const id of ids) { await User.findById(id) } }"],
    ["repository", "class S { async f(ids){ for (const id of ids) { await this.userRepository.findOneBy({ id }) } } }"],
    ["raw query", "async function f(ids){ for (const id of ids) { await pool.query('select 1', [id]) } }"],
    ["indexed loop", "async function f(xs){ for (let i = 0; i < xs.length; i++) { await prisma.user.findFirst(xs[i]) } }"],
  ])("finds it in a %s", (_, code) => expect(ids(code)).toEqual(["n-plus-one"]));

  it.each([
    ["the loop header", "async function f(){ for (const o of await db.order.findMany()) { use(o) } }"],
    ["array find", "function f(xs, ys){ for (const x of xs) { ys.find((y) => y.id === x) } }"],
    ["array find on something named like a database", "function f(names, userDb){ return names.map((n) => userDb.inventory.find((i) => i.name === n)) }"],
    ["a paging loop", "async function f(){ while (true) { const page = await db.user.findMany({ cursor }); if (!page.length) break; } }"],
    ["a retry loop", "async function f(){ for (let i = 0; i < MAX_ATTEMPTS; i++) { await db.user.findFirst({}) } }"],
    ["an indexed batch", "async function f(ids){ for (let i = 0; i < ids.length; i += 50) { await db.user.findMany(ids.slice(i, i + 50)) } }"],
    ["a batched loop", "async function f(chunks){ for (const chunk of chunks) { await db.user.findMany({ where: { id: { in: chunk } } }) } }"],
    ["a fixed list", "async function f(){ for (const r of ['a', 'b']) { await db.role.findUnique({ where: { r } }) } }"],
    ["a function only defined in the loop", "function f(xs){ for (const x of xs) { on(x, function click(){ db.user.findMany() }) } }"],
    ["Map.get in a loop", "function f(xs, users){ for (const x of xs) { users.get(x) } }"],
  ])("ignores %s", (_, code) => expect(ids(code)).toEqual([]));

  it("reports a loop once even with several queries in it", () => {
    const finding = first("async function f(xs){ for (const x of xs) { await db.a.findFirst(x); await db.b.findFirst(x) } }");
    const lesson = conceptById("n-plus-one").lesson(finding, "english");
    expect(lesson.numeric!.answer).toBe(200);
  });

  it("keeps the same id when lines move", () => {
    expect(first("\n\n\n" + example("orders.ts")).id).toBe(first(example("orders.ts")).id);
  });
});

it("ignores minified bundles", () => {
  expect(ids(`try { a() } catch {} // ${"x".repeat(5000)}`)).toEqual([]);
});

describe("requests in a loop that can stop early", () => {
  const loop = (body: string) => `async function f(urls){ for (const url of urls) { const res = await fetch(url); ${body} } }`;
  it.each([
    ["return", "if (res.ok) return res;"],
    ["break", "if (res.ok) break;"],
  ])("ignores a loop that ends with %s", (_, body) => expect(ids(loop(body))).toEqual([]));
  it.each([
    ["a return in a callback", "list.map((x) => { return x; });"],
    ["a break in a switch", "switch (res.status) { case 200: break; }"],
  ])("still reports %s", (_, body) => expect(ids(loop(body))).toEqual(["sequential-requests"]));
});

describe("checking an N+1 fix", () => {
  const source = example("orders.ts");
  const finding = first(source);
  const loop = source.slice(source.indexOf("  for ("), source.indexOf("  return rows"));

  it("accepts one lookup for all customers", () => {
    const fixed = source.replace(
      loop,
      "const customers = await db.customer.findMany({ where: { id: { in: orders.map((o) => o.customerId) } } });\n",
    );
    expect(checkFix(fixed, finding)).toBe("fixed");
  });
  it("accepts a joined query", () => {
    const joined = source.replace(loop, "").replace("take: limit,", "take: limit, include: { customer: true },");
    expect(checkFix(joined, finding)).toBe("fixed");
  });
  it("does not accept Promise.all, which still runs 100 queries", () => {
    const parallel = source.replace(loop, "await Promise.all(orders.map((o) => db.customer.findUnique({ where: { id: o.customerId } })));\n");
    expect(checkFix(parallel, finding)).toBe("still-there");
  });
  it("is not fooled by turning the loop into a while loop", () => {
    const disguised = source.replace(loop, "while (orders.length) { const o = orders.pop(); await db.customer.findUnique({ where: { id: o.customerId } }); }\n");
    expect(checkFix(disguised, finding)).toBe("still-there");
  });
  it("accepts batches of ids", () => {
    const batched = source.replace(loop, "for (const batch of batches) { await db.customer.findMany({ where: { id: { in: batch } } }); }\n");
    expect(checkFix(batched, finding)).toBe("fixed");
  });
  it("notices when the lookup was just deleted", () => expect(checkFix(source.replace(loop, ""), finding)).toBe("removed"));
  it("reports broken syntax", () => expect(checkFix(source + "}}", finding)).toBe("syntax"));
});

describe("sql-injection", () => {
  it.each([
    ["concatenation", "function f(id){ return db.query('SELECT * FROM t WHERE id = ' + id) }"],
    ["prisma unsafe", "function f(id){ return prisma.$queryRawUnsafe(`DELETE FROM t WHERE id = ${id}`) }"],
  ])("finds %s", (_, code) => expect(ids(code)).toEqual(["sql-injection"]));

  it.each([
    ["parameters", "function f(id){ return db.query('SELECT * FROM t WHERE id = $1', [id]) }"],
    ["tagged templates", "function f(id){ return prisma.$queryRaw`SELECT * FROM t WHERE id = ${id}` }"],
    ["constants", "function f(){ return db.query(`SELECT * FROM ${TABLE}`) }"],
    ["text that is not SQL", "function f(x){ return search.query(`hello ${x}`) }"],
  ])("ignores %s", (_, code) => expect(ids(code)).toEqual([]));

  it("shows what the database receives", () => {
    expect(first(example("customers.ts")).detail.after).toBe("SELECT * FROM customers WHERE email = '' OR '1'='1'");
  });
  it("accepts a parameter as the fix", () => {
    const source = example("customers.ts");
    const fixed = source.replace(/`[^`]*`/, '"SELECT * FROM customers WHERE email = $1", [email]');
    expect(checkFix(fixed, first(source))).toBe("fixed");
    expect(checkFix("export async function findCustomer() {}", first(source))).toBe("removed");
  });
});

describe("sequential-requests", () => {
  it("ignores paging, where each request needs the last", () => {
    expect(ids("async function f(){ let c; while (true) { const r = await fetch(url + c); c = r.next } }")).toEqual([]);
  });
  it("accepts Promise.all", () => {
    const source = example("delivery.ts");
    const fixed = "export async function getDeliveryTimes(shops) { return Promise.all(shops.map((s) => fetch(s.id))) }";
    expect(checkFix(fixed, first(source))).toBe("fixed");
  });
});

describe("swallowed-error", () => {
  const picture = (source: string) => conceptById("swallowed-error").lesson(first(source), "english").picture;

  it("shows what fails, where the error is lost and what runs anyway", () => {
    expect(picture(example("payments.ts"))).toEqual({
      kind: "path",
      fails: { line: 5, code: "await gateway.charge({ orderId, amount });" },
      lost: { line: 6, code: "catch (error) {}" },
      next: { line: 8, code: 'return { orderId, status: "paid" };' },
    });
  });
  it("points at the first line that can fail, exactly as written", () => {
    const source = "async function f(){ try { const url = '/pay'; const later = () => a(); await fetch(url, 'a   b') } catch {} }";
    expect(picture(source)).toMatchObject({ fails: { code: "await fetch(url, 'a   b')" } });
    expect(picture("function f(){ try { const url = '/pay' } catch {} }")).toBeUndefined();
  });
  it("does not send a locally handled throw to the outer catch", () => {
    expect(picture("function f(){ try { try { throw 1; } catch(e) { return e; } } catch {} done(); }")).toBeUndefined();
    expect(picture("function f(){ try { return; throw 1; } catch {} done(); }")).toBeUndefined();
    expect(picture("function f(){ try { throw 1; } catch {} done(); }")).toMatchObject({
      fails: { code: "throw 1;" }, next: { code: "done();" },
    });
  });
  it("only claims what the code shows", () => {
    expect(picture("function f(){ try { a() } catch {} }")).not.toHaveProperty("next");
    expect(picture("function f(){ try { a() } catch {} finally { return 1 } b() }")).not.toHaveProperty("next");
    expect(picture("function f(){ try { a() } catch {} function b(){} }")).not.toHaveProperty("next");
    expect(picture("function f(){ try {} catch {} }")).toBeUndefined();
  });
  it("ignores a catch that explains itself", () => {
    expect(ids("function f(){ try { a() } catch { /* cache is optional */ } }")).toEqual([]);
  });
  it("accepts handling it or removing try/catch", () => {
    const source = example("payments.ts");
    expect(checkFix(source.replace("catch (error) {}", "catch (error) { throw error }"), first(source))).toBe("fixed");
    expect(checkFix("export async function chargeCustomer() { await gateway.charge() }", first(source))).toBe("fixed");
  });
});

it("skips files that do not parse", () => expect(detect("function (", "a.ts")).toBeUndefined());
it("reads JSX", () => expect(detect("export const A = () => <p>hi</p>", "a.tsx")).toEqual([]));

it("does not prime speech recognition to hear 101 as N+1", () => {
  const [finding] = detect("async function f(orders) { for (const o of orders) await db.customer.findUnique({ where: { id: o.id } }); }", "a.ts")!;
  expect(finding!.conceptId).toBe("n-plus-one");
  expect(finding!.terms).not.toContain("N+1");
});
