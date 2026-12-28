import type { Sarvam } from "./mentor";

/** Measured on real replies: correct text scored above this, wrong text below. */
const MIN_TRUST = 0.8;

export interface Drafting<Draft> {
  /** Asks a model for one draft. */
  write(): Promise<string>;
  /** Undefined when the reply is unreadable or breaks a rule that code can check. */
  read(reply: string): Draft | undefined;
  /** How sure a second model is, from 0 to 1. It catches what the writer gets wrong. */
  trust(draft: Draft): Promise<number>;
  /** For drafts whose real scores show another limit. */
  minTrust?: number;
  /** Written at the same time. The most trusted one wins. */
  drafts: number;
  /** How many times to try before giving up. */
  rounds: number;
  /** Hears of each step as it starts. */
  began?(step: "writing" | "checking" | "rewriting"): void;
  /** False once nobody is waiting, so Halo stops paying for it. */
  wanted?(): boolean;
}

/** Everything a model writes for the learner comes through here: draft, check, try again, or nothing. */
export async function acceptedDraft<Draft>({ write, read, trust, minTrust = MIN_TRUST, drafts, rounds, began = () => {}, wanted = () => true }: Drafting<Draft>): Promise<Draft | undefined> {
  const attempt = async (round: number) => {
    began(round === 0 ? "writing" : "rewriting");
    const draft = read(await write());
    if (!draft || !wanted()) return undefined;
    began("checking");
    return { draft, trust: await trust(draft) };
  };
  for (let round = 0; round < rounds && wanted(); round++) {
    const tries = await Promise.allSettled(Array.from({ length: drafts }, () => attempt(round)));
    if (tries.every((t) => t.status === "rejected")) throw (tries[0] as PromiseRejectedResult).reason;
    const best = tries
      .flatMap((t) => (t.status === "fulfilled" && t.value && t.value.trust >= minTrust ? [t.value] : []))
      .sort((x, y) => y.trust - x.trust)[0];
    if (best) return wanted() ? best.draft : undefined;
  }
  return undefined;
}

/** Prism picks one option. Its confidence counts only when it picks `good`. */
export async function trustIn(sarvam: Sarvam, state: unknown, question: string, good: string, criteria: Record<string, string>): Promise<number> {
  const { choice, confidence } = await sarvam.choose(state, question, criteria);
  return choice === good ? confidence : 0;
}

/** Models wrap JSON in prose or fences. */
export function jsonIn(reply: string): any {
  try {
    return JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
  } catch {
    return undefined;
  }
}
