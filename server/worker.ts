import { Counter as Counts, type Day, type Limits, type Verdict } from "./limits";
import { handle } from "./proxy";

/** The parts of Cloudflare's API used here, so its types are not another dependency. */
interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
}
interface State {
  storage: Storage;
  blockConcurrencyWhile(work: () => Promise<void>): void;
}
interface Env {
  SARVAM_API_KEY: string;
  REQUESTS_PER_MINUTE: number;
  RUPEES_PER_DAY: number;
  EVERYONE_RUPEES_PER_DAY: number;
  COUNTER: { idFromName(name: string): unknown; get(id: unknown): { fetch(url: string, init: RequestInit): Promise<Response> } };
}

/** One instance for everyone, so the daily limit is exact and survives a restart. */
export class Counter {
  private counts: Counts;

  constructor(private readonly state: State, env: Env) {
    const limits: Limits = { requestsPerMinute: env.REQUESTS_PER_MINUTE, perDay: env.RUPEES_PER_DAY, everyonePerDay: env.EVERYONE_RUPEES_PER_DAY };
    this.counts = new Counts(limits);
    state.blockConcurrencyWhile(async () => {
      this.counts = new Counts(limits, await state.storage.get<Day>("day"));
    });
  }

  async fetch(request: Request): Promise<Response> {
    const { person, cost } = (await request.json()) as { person: string; cost: number };
    const verdict = this.counts.take(person, cost, Date.now());
    if (verdict === "ok") await this.state.storage.put("day", this.counts.day);
    return new Response(verdict);
  }
}

export default {
  fetch: (request: Request, env: Env) =>
    handle(request, {
      apiKey: env.SARVAM_API_KEY,
      take: async (person, cost) => {
        const counter = env.COUNTER.get(env.COUNTER.idFromName("everyone"));
        return (await (await counter.fetch("https://counter/", { method: "POST", body: JSON.stringify({ person, cost }) })).text()) as Verdict;
      },
    }),
};
