/** What one person, and everyone together, may use. The daily limits are in rupees of Sarvam credit, because one request can cost a hundred times another. */
export interface Limits {
  requestsPerMinute: number;
  perDay: number;
  everyonePerDay: number;
}

/** Kept for one day in India, then replaced. Holds rupees by network address, never what was sent. */
export interface Day {
  date: string;
  total: number;
  people: Record<string, number>;
}

export type Verdict = "ok" | "slow-down" | "used-up";

const MINUTE = 60_000;
const INDIA = 5.5 * 60 * MINUTE;

export class Counter {
  private minute = 0;
  private recent = new Map<string, number>();

  constructor(private readonly limits: Limits, public day: Day = { date: "", total: 0, people: {} }) {}

  /** Counts a request only when it is allowed, so a refused caller cannot use up everyone's day. */
  take(person: string, cost: number, now: number): Verdict {
    const date = new Date(now + INDIA).toISOString().slice(0, 10);
    if (date !== this.day.date) this.day = { date, total: 0, people: {} };
    const minute = Math.floor(now / MINUTE);
    if (minute !== this.minute) {
      this.minute = minute;
      this.recent.clear();
    }
    const today = this.day.people[person] ?? 0;
    const lately = this.recent.get(person) ?? 0;
    if (today + cost > this.limits.perDay || this.day.total + cost > this.limits.everyonePerDay) return "used-up";
    if (lately >= this.limits.requestsPerMinute) return "slow-down";
    this.recent.set(person, lately + 1);
    this.day.people[person] = today + cost;
    this.day.total += cost;
    return "ok";
  }
}

/** One home or phone gets a whole block of IPv6 addresses, so a block counts as one person. */
export function personAt(address: string): string {
  if (!address.includes(":")) return address;
  const [head = "", tail] = address.split("::");
  const start = head.split(":").filter(Boolean);
  const end = tail?.split(":").filter(Boolean) ?? [];
  const groups = tail === undefined ? start : [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill("0"), ...end];
  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":");
}
