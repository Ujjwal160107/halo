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
    ["writes, which load nothing", "async function f(xs){ for (const x of xs) { await pool.query('INSERT INTO t VALUES ($1)', [x]) } }"],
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

it.each([
  ["database reads", "await db.city.findUnique({ where: { id: city.id } })"],
  ["requests", "await fetch(city.url)"],
])("ignores %s over a fixed list, which never grows", (_, call) => {
  const loop = (list: string) => `async function f(cities){ for (const city of ${list}) { ${call} } }`;
  expect(ids(loop("CITIES"))).toEqual([]);
  expect(ids(loop("cities"))).toHaveLength(1);
});

it("ignores minified bundles", () => {
  expect(ids(`try { await a() } catch {} // ${"x".repeat(5000)}`)).toEqual([]);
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
    ["a value inside quotes", "function f(q){ return db.query(`SELECT * FROM t WHERE name LIKE '%${q}%' AND shop = $1`, [shop]) }"],
    ["a value next to parameters", "function f(id){ return db.query(`SELECT * FROM t WHERE shop = $1 AND id = ${id}`, [shop]) }"],
    ["a list of values", "function f(ids){ return db.query(`SELECT * FROM t WHERE id IN (${ids.join()})`) }"],
    ["inserted values", "function f(a, b){ return db.query(`INSERT INTO t (a, b) VALUES (${a}, ${b})`) }"],
    ["a parameter that shares a constant's name", "const id = 'a'; function f(id){ return db.query(`SELECT * FROM t WHERE id = ${id}`) }"],
    ["a variable that can change", "function f(q){ let id = 'a'; id = q; return db.query(`SELECT * FROM t WHERE id = ${id}`) }"],
    ["a loop variable that shares a constant's name", "const id = 'a'; function f(ids){ for (const id of ids) db.query(`DELETE FROM t WHERE id = ${id}`) }"],
    ["a caught value that shares a constant's name", "const id = 'a'; function f(){ try { g() } catch (id) { db.query(`DELETE FROM t WHERE id = ${id}`) } }"],
    ["a parameter of an outer function", "const id = 'a'; function f(id){ return ids.map(() => db.query(`DELETE FROM t WHERE id = ${id}`)) }"],
    ["arithmetic", "function f(x){ return db.query(`UPDATE t SET stock = stock - ${x}`) }"],
    ["the end of a range", "function f(x){ return db.query(`SELECT * FROM t WHERE a BETWEEN 1 AND ${x}`) }"],
    ["the start of a range", "function f(x){ return db.query(`SELECT * FROM t WHERE a BETWEEN ${x} AND 5`) }"],
    ["a function's argument", "function f(x){ return db.query(`SELECT * FROM t WHERE a = LOWER(${x})`) }"],
    ["a value after a function call", "function f(x){ return db.query(`INSERT INTO t (a, b) VALUES (NOW(), ${x})`) }"],
    ["a list of values next to parameters", "function f(shop, ids){ return db.query(`SELECT * FROM t WHERE shop = $1 AND id IN (${ids.join()})`, [shop]) }"],
    ["prisma unsafe", "function f(id){ return prisma.$queryRawUnsafe(`DELETE FROM t WHERE id = ${id}`) }"],
  ])("finds %s", (_, code) => expect(ids(code)).toEqual(["sql-injection"]));

  it.each([
    ["parameters", "function f(id){ return db.query('SELECT * FROM t WHERE id = $1', [id]) }"],
    ["tagged templates", "function f(id){ return prisma.$queryRaw`SELECT * FROM t WHERE id = ${id}` }"],
    ["constants", "function f(){ return db.query(`SELECT * FROM ${TABLE}`) }"],
    ["text written in the same file", "const id = 'a'; function f(){ return db.query(`SELECT * FROM t WHERE id = '${id}'`) }"],
    ["text whose name another function reuses", "function g(id){} function h(){ const id = 'b' } function f(){ const id = 'a'; return db.query(`SELECT * FROM t WHERE id = '${id}'`) }"],
    ["a list of placeholders", "function f(ids){ return db.query(`SELECT * FROM t WHERE id IN (${ids.map(() => '?')})`, ids) }"],
    ["placeholders with a name", "function f(ids){ const marks = ids.map((_, i) => `$${i + 1}`).join(); return db.query(`SELECT * FROM t WHERE id IN (${marks})`, ids) }"],
    ["column names to insert", "function f(cols, v){ return db.query(`INSERT INTO t (${cols}) VALUES ($1)`, [v]) }"],
    ["a piece of a condition", "function f(where, v){ return db.query(`SELECT * FROM t WHERE ${where} AND (${where})`, v) }"],
    ["a quoted table name", "function f(t){ return db.query(`SELECT * FROM \"${t}\"`) }"],
    ["double quotes, where the lesson's example does nothing", "function f(x){ return db.query(`SELECT * FROM t WHERE a = \"${x}\"`) }"],
    ["a numbered placeholder", "function f(v){ return db.query(`UPDATE t SET a = $1 WHERE id = $${v.length}`, v) }"],
    // A parameter cannot replace these, so the lesson's fix would be wrong.
    ["a table or column name", "function f(table, columns){ return db.query(`SELECT ${columns} FROM ${table}`) }"],
    ["a number", "function f(page){ return db.query(`SELECT * FROM t LIMIT ${Number(page)}`) }"],
    ["text that is not SQL", "function f(x){ return search.query(`hello ${x}`) }"],
  ])("ignores %s", (_, code) => expect(ids(code)).toEqual([]));

  it("shows what the database receives", () => {
    expect(first(example("customers.ts")).detail.after).toBe("SELECT * FROM customers WHERE email = '' OR '1'='1'");
  });
  it.each([
    ["SELECT * FROM t WHERE a = '${x}'", true],
    ["SELECT count(*) FROM t WHERE b = 1 AND a = '${x}'", true],
    ["SELECT a FROM t WHERE b = 1 UNION SELECT a FROM u WHERE a = '${x}'", false],
    ["SELECT a FROM t WHERE b = 1 GROUP BY a HAVING a = '${x}'", false],
    ["SELECT a FROM t; DELETE FROM t WHERE a = '${x}'", false],
    ["SELECT * FROM t WHERE (a = '${x}')", false],
  ])("says every row matches only when it does: %s", (sql, all) => {
    const finding = first("function f(x){ return db.query(`" + sql + "`) }");
    expect(conceptById("sql-injection").lesson(finding, "english").explanation.text.startsWith("Every row matches")).toBe(all);
  });
  it("accepts a parameter as the fix", () => {
    const source = example("customers.ts");
    const fixed = source.replace(/`[^`]*`/, '"SELECT * FROM customers WHERE email = $1", [email]');
    expect(checkFix(fixed, first(source))).toBe("fixed");
    expect(checkFix("export async function findCustomer() {}", first(source))).toBe("removed");
  });
});

describe("sequential-requests", () => {
  it.each([
    ["a wait helper", "await sleep(200)"],
    ["a timer", "await new Promise((r) => setTimeout(r, 200))"],
    ["a timer callback", "await new Promise((done) => { setTimeout(() => { done() }, 200) })"],
  ])("ignores a loop slowed down on purpose with %s", (_, pause) => {
    expect(ids(`async function f(urls){ for (const url of urls) { await fetch(url); ${pause} } }`)).toEqual([]);
  });
  it.each([
    ["an abort timer", "const c = new AbortController(); setTimeout(() => c.abort(), 5000);"],
    ["a comment", "// wait (all)\n"],
    ["a string", "log('sleep()');"],
  ])("is not put off by %s", (_, code) => {
    expect(ids(`async function f(urls){ for (const url of urls) { ${code} await fetch(url) } }`)).toEqual(["sequential-requests"]);
  });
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
  });
  it("does not send a locally handled failure to the outer catch", () => {
    expect(picture("async function f(){ try { try { await a(); } catch(e) { await b(e); } } catch {} done(); }")).toBeUndefined();
    expect(picture("async function f(){ try { throw 1; await a(); } catch {} done(); }")).toMatchObject({
      fails: { code: "throw 1;" }, next: { code: "done();" },
    });
  });
  it("only claims what the code shows", () => {
    expect(picture("async function f(){ try { await a() } catch {} }")).not.toHaveProperty("next");
    expect(picture("async function f(){ try { await a() } catch {} finally { return 1 } b() }")).not.toHaveProperty("next");
    expect(picture("async function f(){ try { await a() } catch {} function b(){} }")).not.toHaveProperty("next");
  });
  it.each([
    ["an action that then looks done", "async function f(){ try { await mailer.send(x) } catch {} return { sent: true } }"],
    ["loaded data that silently stays old", "async function f(){ try { state.items = await api.list() } catch {} render() }"],
    ["a lookup whose failure looks like 'not found'", "async function f(id){ try { return await db.user.findUnique(id) } catch {} }"],
    ["a chained request", "async function f(){ try { await fetch(url).then((r) => r.json()) } catch {} }"],
    ["a stream cut short", "async function f(s){ let out = ''; try { for await (const part of s) out += part } catch {} return out }"],
    ["a file that was never written", "function f(){ try { fs.writeFileSync(path, data) } catch {} }"],
    ["an optional call", "async function f(){ try { await mailer?.send(x) } catch {} }"],
    ["work started earlier", "async function f(pending){ try { await pending } catch {} }"],
    ["a spinner that stops", "async function f(){ try { await load(); state.loading = false } catch {} }"],
    ["a flag set before the work", "async function f(){ let ok; try { ok = true; await pay() } catch {} return ok }"],
  ])("finds %s", (_, code) => expect(ids(code)).toEqual(["swallowed-error"]));

  // Each shape was a false alarm in published packages.
  it.each([
    ["nothing that can fail", "function f(){ try { const url = '/pay' } catch {} }"],
    ["a local value with a fallback", "function f(s){ let v = {}; try { v = JSON.parse(s) } catch {} return v }"],
    ["a failure that gets its own result", "async function f(){ try { await send(); return true } catch {} return false }"],
    ["a flag that only success sets", "async function f(){ let ok = false; try { await send(); ok = true } catch {} return ok }"],
    ["the next candidate in a search", "async function f(xs){ for (const x of xs) { try { return await load(x) } catch {} } }"],
    ["a look at a file that may not exist", "async function f(){ let s; try { s = await fs.stat(p) } catch {} if (!s) return; use(s) }"],
    ["cleanup", "async function f(){ try { await server.close() } catch {} }"],
    ["optional cleanup", "async function f(){ try { await server?.close() } catch {} }"],
    ["cleanup of a file", "function f(){ try { fs.unlinkSync(tmp) } catch {} }"],
    ["a second failure while handling the first", "async function f(){ try { await a() } catch (e) { try { await report(e) } catch {} throw e } }"],
    ["work inside finally", "async function f(){ try { await a() } finally { try { await b() } catch {} } }"],
    ["an optional module", "async function f(){ let m; try { m = await import('sharp') } catch {} return m }"],
    ["an optional hook", "function f(){ try { onRequest(span) } catch {} }"],
    ["a runtime feature check", "function f(){ try { Object.defineProperty(a, 'b', c) } catch {} }"],
    ["a function that is only defined there", "function f(){ let x; try { x = () => send() } catch {} return x }"],
  ])("ignores %s", (_, code) => expect(ids(code)).toEqual([]));

  it("ignores a catch that explains itself", () => {
    expect(ids("async function f(){ try { await a() } catch { /* cache is optional */ } }")).toEqual([]);
  });
  it("accepts handling it or removing try/catch", () => {
    const source = example("payments.ts");
    expect(checkFix(source.replace("catch (error) {}", "catch (error) { throw error }"), first(source))).toBe("fixed");
    expect(checkFix("export async function chargeCustomer() { await gateway.charge() }", first(source))).toBe("fixed");
  });
});

describe("a change that only makes the problem quiet is not a fix", () => {
  it.each([
    ["orders.ts", /\borders\b/g, "ORDERS"],
    ["delivery.ts", /\bshops\b/g, "SHOPS"],
    ["delivery.ts", /(for \(.*\{)/, "$1 await sleep(5);"],
    ["customers.ts", /\bemail\b(?=[,}):])/g, "EMAIL"],
    ["customers.ts", /'(\$\{\w+\})'/, '"$1"'],
    ["payments.ts", /await gateway/, "gateway"],
  ])("%s: %s to %s", (file, from, to) => {
    const source = example(file);
    const edited = source.replace(from, to);
    expect(edited).not.toBe(source);
    expect(ids(edited)).toEqual([]);
    expect(checkFix(edited, first(source))).toBe("still-there");
  });

  it("does not count a quiet one that was there before", () => {
    const code = (body: string) => `async function f(){ ${body} try { await server.close() } catch {} }`;
    const finding = first(code("try { await pay() } catch {}"));
    expect(checkFix(code("await pay();"), finding)).toBe("fixed");
    expect(checkFix(code("try { pay() } catch {}"), finding)).toBe("still-there");
  });
  it("accepts telling the caller", () => {
    const finding = first("async function f(){ try { await pay() } catch {} }");
    expect(checkFix("async function f(){ try { await pay(); return true } catch {} return false }", finding)).toBe("fixed");
  });
});

it("skips files that do not parse", () => expect(detect("function (", "a.ts")).toBeUndefined());
it("reads JSX", () => expect(detect("export const A = () => <p>hi</p>", "a.tsx")).toEqual([]));

it("does not prime speech recognition to hear 101 as N+1", () => {
  const [finding] = detect("async function f(orders) { for (const o of orders) await db.customer.findUnique({ where: { id: o.id } }); }", "a.ts")!;
  expect(finding!.conceptId).toBe("n-plus-one");
  expect(finding!.terms).not.toContain("N+1");
});
