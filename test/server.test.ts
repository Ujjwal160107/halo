import { expect, it } from "vitest";
import { Counter, personAt, type Verdict } from "../server/limits";
import { handle } from "../server/proxy";
import { SarvamClient, SarvamError } from "../src/sarvam/client";

const LIMITS = { requestsPerMinute: 3, perDay: 5, everyonePerDay: 7 };
const NOON = Date.UTC(2026, 11, 28, 6, 30);
const MINUTE = 60_000;

it("slows a person down for a minute without spending their day", () => {
  const counter = new Counter(LIMITS);
  expect([1, 2, 3, 4].map(() => counter.take("a", 1, NOON))).toEqual(["ok", "ok", "ok", "slow-down"]);
  expect(counter.day.people).toEqual({ a: 3 });
  expect(counter.take("b", 1, NOON)).toBe("ok");
  expect(counter.take("a", 1, NOON + MINUTE)).toBe("ok");
});

it("stops a person, then everyone, and starts again at midnight in India", () => {
  const counter = new Counter(LIMITS);
  const at = (minutes: number) => NOON + minutes * MINUTE;
  for (let i = 0; i < 5; i++) expect(counter.take("a", 1, at(i))).toBe("ok");
  expect(counter.take("a", 1, at(6))).toBe("used-up");
  expect([counter.take("b", 1, at(6)), counter.take("b", 1, at(7)), counter.take("c", 1, at(8))]).toEqual(["ok", "ok", "used-up"]);
  expect(counter.take("a", 1, Date.UTC(2026, 11, 28, 18, 29))).toBe("used-up");
  expect(counter.take("a", 1, Date.UTC(2026, 11, 28, 18, 30))).toBe("ok");
});

it("refuses one request that would go over what is left", () => {
  const counter = new Counter(LIMITS);
  expect([counter.take("a", 4, NOON), counter.take("a", 2, NOON), counter.take("a", 1, NOON)]).toEqual(["ok", "used-up", "ok"]);
});

it("carries on from the saved day after a restart", () => {
  const counter = new Counter(LIMITS, { date: "2026-12-28", total: 7, people: {} });
  expect(counter.take("a", 1, NOON)).toBe("used-up");
});

it("counts a block of IPv6 addresses as one person", () => {
  expect(personAt("203.0.113.9")).toBe("203.0.113.9");
  expect(personAt("2001:db8:1:2:aaaa::1")).toBe(personAt("2001:0db8:1:2:bbbb:c:d:e"));
  expect(personAt("2001:db8::1")).toBe("2001:db8:0:0");
  expect(personAt("2001:db8:1:3::1")).not.toBe(personAt("2001:db8:1:2::1"));
});

/** Halo's real client, talking to the server, which talks to a stand-in for Sarvam. */
function setup(reply: () => Response = () => Response.json({}), verdict: Verdict = "ok") {
  const sent: { url: string; init: RequestInit }[] = [];
  const people: string[] = [];
  const costs: number[] = [];
  const pass = async (url: string | URL | Request, init?: RequestInit) => {
    // A browserless `Request` leaves the length to the network layer, which always sends it.
    const body = new Uint8Array(await new Response(init!.body).arrayBuffer());
    const type = new Request("http://x", { ...init, method: "POST" }).headers.get("content-type")!;
    const boundary = init!.body instanceof FormData ? "multipart/form-data; boundary=x" : type;
    const headers = { ...(init!.headers as Record<string, string>), "content-type": boundary, "content-length": String(body.length), "cf-connecting-ip": "203.0.113.9" };
    return handle(new Request(String(url), { method: init!.method, body, headers }), {
      apiKey: "shared-key",
      take: async (person, cost) => (people.push(person), costs.push(cost), verdict),
      send: (async (to: string, options: RequestInit) => (sent.push({ url: to, init: options }), reply())) as unknown as typeof fetch,
    });
  };
  return { sent, people, costs, pass, client: new SarvamClient({ baseUrl: "https://halo.test", fetch: pass as typeof fetch, retryDelayMs: 1 }) };
}

it("lets every request Halo makes through, with the shared key added by the server", async () => {
  const { client, sent, people, costs } = setup(() => Response.json({
    choices: [{ message: { content: "hi" } }], answers: { answer: { choice: "yes", confidence: 1 } },
    transcript: "t", transliterated_text: "r", audios: ["a"],
  }));
  const say = [{ role: "user" as const, content: "x" }];
  expect(await client.chat(say)).toBe("hi");
  expect(await client.write(say)).toBe("hi");
  expect(await client.choose({}, "?", { yes: "y" })).toEqual({ choice: "yes", confidence: 1 });
  expect(await client.transcribe(new Uint8Array(28 * 32_000), "hi-IN", ["a"])).toBe("t");
  expect(await client.toRoman("क")).toBe("r");
  expect(await client.speak("x", "hi-IN")).toBe("a");
  expect(sent).toHaveLength(6);
  for (const { url, init } of sent) {
    expect(url).toMatch(/^https:\/\/api\.sarvam\.ai\//);
    expect(init.headers).toMatchObject({ "api-subscription-key": "shared-key" });
  }
  const [chatting, writing, choosing, hearing, , speaking] = costs;
  expect(chatting).toBeCloseTo(0.05, 2);
  expect(writing).toBeCloseTo(1.95, 1);
  expect(choosing).toBeLessThan(0.01);
  expect(hearing).toBe(0.49);
  expect(speaking).toBe(0.002);
  expect(new Set(people)).toEqual(new Set(["203.0.113.9"]));
});

const post = (path: string, body: string, headers = {}) =>
  [`https://halo.test${path}`, { method: "POST", body, headers: { "content-type": "application/json", ...headers } }] as const;
const chat = (changes: object) => JSON.stringify({ model: "glm5.3", messages: [], max_tokens: 100, ...changes });

it.each([
  ["another path", 404, "/v1/anything", "{}"],
  ["an inherited name as a path", 404, "/constructor", "{}"],
  ["another model", 400, "/v2/chat/completions", chat({ model: "deepseek" })],
  ["a longer answer", 400, "/v2/chat/completions", chat({ max_tokens: 50_000 })],
  ["no limit on the answer", 400, "/v2/chat/completions", chat({ max_tokens: undefined })],
  ["several answers at once", 400, "/v2/chat/completions", chat({ n: 20 })],
  ["text that is too long to speak", 400, "/text-to-speech", JSON.stringify({ model: "bulbul:v4-flash", text: "x".repeat(2501) })],
  ["text that is too long to spell", 400, "/transliterate", JSON.stringify({ input: "x".repeat(2501) })],
  ["broken JSON", 400, "/transliterate", "{"],
  ["null", 400, "/transliterate", "null"],
  ["a huge body", 413, "/transliterate", JSON.stringify({ input: "x".repeat(100_000) })],
])("refuses %s before it costs anything", async (_name, status, path, body) => {
  const { pass, sent, people } = setup();
  expect((await pass(...post(path, body))).status).toBe(status);
  expect([sent.length, people.length]).toEqual([0, 0]);
});

it.each<[string, Verdict, number, string]>([
  ["the day is used up", "used-up", 200, "credits"],
  ["requests come too fast", "slow-down", 200, "busy"],
  ["the shared key fails, which the learner cannot fix", "ok", 401, "busy"],
  ["the shared credits run out", "ok", 402, "credits"],
])("when %s, Halo hears it as the right problem", async (_name, verdict, status, failure) => {
  const { client, sent } = setup(() => new Response("{\"error\":{\"message\":\"account 123\"}}", { status }), verdict);
  const error = await client.toRoman("क").catch((e) => e);
  expect(error).toBeInstanceOf(SarvamError);
  expect(error.failure).toBe(failure);
  expect(error.message).not.toContain("123");
  if (verdict !== "ok") expect(sent).toHaveLength(0);
});
