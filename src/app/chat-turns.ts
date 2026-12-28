import { redact } from "../core/redact";
import { EXCERPT_LIMIT } from "../shared/view";
import { patterns } from "./topic-keywords";

/** One side's part of an exchange. Everything an agent says in one go is a single turn. */
export interface ChatTurn {
  who: "learner" | "agent";
  text: string;
  /** Unix milliseconds, when the log says. */
  at?: number;
}

const MAX_TURN = 4000;
const PATH = /^["'`(<[]*(?:(?:~|\.{1,2})?\/\w|[A-Za-z]:\\)|\/[^/\s]+\//;

/** What was said, without code blocks or paths. Fences go before the cut, or half a block would turn the text inside out. */
export function prose(text: string): string {
  const clean = text
    .replace(/(```|~~~)[\s\S]*?(?:\1|$)/g, "\n")
    .split("\n")
    .map((line) => line.split(/\s+/).filter((word) => /^https?:/i.test(word) || !PATH.test(word)).join(" ").trim())
    .filter(Boolean)
    .join("\n");
  return shorten(clean, MAX_TURN);
}

/** When the learner last wrote. An agent working by itself, or a renamed chat, does not make a chat the current one. */
export const lastActive = (turns: ChatTurn[]) => turns.findLast((t) => t.who === "learner" && t.at)?.at ?? turns.findLast((t) => t.at)?.at;

const CREDENTIAL = /password|passphrase|secret|token(?!i[sz])|credential|api[ _-]?key|bearer|authorization:/i;
const ASSIGNED = /(?:password|passphrase|secret|token|credential|api[ _-]?key|bearer|authorization)\w*["'`]?\s*(?:[:=]|\bis\b|\bare\b)/i;
const OPAQUE = /https?:|www\.|@|[A-Za-z0-9_+/=-]{24,}/i;
/** Concepts whose names contain a credential word. */
const SAFE_PHRASE = /\b(?:(?:refresh|access|csrf|session|bearer|id) tokens?(?: (?:rotation|expiry|refresh))?|token (?:buckets?|rotation|expiry|refresh|limits?|counts?|budgets?)|password (?:hashing|resets?)|secrets? (?:management|managers?|rotation)|api key rotation)\b/gi;

/** Learners ask about tokens and passwords, so a sentence naming one keeps its known concepts and loses every other word. */
function conceptsIn(sentence: string): string {
  const known = patterns.map(({ match }) => match.exec(sentence)?.[0]);
  return [...new Set([...(sentence.match(SAFE_PHRASE) ?? []), ...known.filter((word) => word !== undefined)])].join(", ");
}

/** Errs towards hiding too much. Private words that look like ordinary ones can still get through. */
function withoutSecrets(text: string): string {
  return redact(text).split("\n").flatMap((line) => {
    if (ASSIGNED.test(line)) return [];
    const nearCredential = CREDENTIAL.test(line);
    return line.split(/(?<=[.!?।])\s+/).map((sentence) => {
      if (/\[hidden\]|\S@\S+\.\S/.test(sentence)) return "";
      if (CREDENTIAL.test(sentence)) return conceptsIn(sentence);
      return sentence.split(/\s+/).filter((word) => !OPAQUE.test(word) && !(nearCredential && /\d/.test(word))).join(" ");
    }).filter(Boolean).join(" ").trim();
  }).filter(Boolean).join("\n");
}

const NAMES = { learner: "Learner: ", agent: "Agent: " };
/** The question is what the learner cares about, so an agent's long answer cannot push it out. */
const SHARE = { learner: 700, agent: 1500 };
const FILLER = /^(?:ok(?:ay)?|y(?:es|eah|ep)|no|sure|thanks?|thank you|continue|go ahead|do it|please do|haan|theek hai|हाँ|ठीक है)[\s.!,]*$/i;

function shorten(text: string, room: number): string {
  if (text.length <= room) return text;
  const start = Math.floor(room * 0.65);
  return text.slice(0, start).replace(/\s\S*$/, "") + " … " + text.slice(text.length - (room - start - 3)).replace(/^\S*\s/, "");
}

/** Opt-in only: the one place that decides which words of a chat may leave the machine. */
export function excerpt(turns: ChatTurn[]): string {
  const recent = turns.slice(-8)
    .map(({ who, text }) => ({ who, text: withoutSecrets(text) }))
    .filter(({ text }) => text && !FILLER.test(text))
    .slice(-4);
  const parts: string[] = [];
  let room = EXCERPT_LIMIT;
  for (const { who, text } of recent.reverse()) {
    if (room < 40) break;
    const part = NAMES[who] + shorten(text, Math.min(SHARE[who], room) - NAMES[who].length);
    parts.unshift(part);
    room -= part.length + 1;
  }
  return parts.join("\n");
}
