import type { ChatTurn } from "./chat-turns";

// Offline catalogue, also used when remote discovery is disabled.
export const topics: Record<string, string> = {
  "Caching": "cach(?:e[ds]?|ing)", "Cache expiry": "ttl|time.to.live|cache expiry",
  "Redis": "redis", "Express": "express(?:\\.js)?", "REST APIs": "rest(?:ful)? api[s]?|endpoints?",
  "API design": "apis?", "Authentication": "auth(?:entication)?|login|sign.in",
  "Authorization": "authorization|permissions?|rbac", "OAuth": "oauth2?", "JWT": "jwt",
  "Rate limiting": "rate.limit(?:ing|er)?", "WebSockets": "websockets?", "Webhooks": "webhooks?",
  "Database queries": "database[s]?|sql|queries|prisma", "PostgreSQL": "postgres(?:ql)?",
  "Transactions": "transactions?", "Concurrency": "concurren(?:cy|t)|race condition[s]?|parallel",
  "Async programming": "async|await|promises?", "Queues": "queues?|workers?",
  "Error handling": "try.catch|error handling|exceptions?|retries", "N+1 queries": "n\\+1",
  "Testing": "tests?|testing|vitest|jest", "TypeScript": "typescript|tsx?", "JavaScript": "javascript|jsx?",
  "Node.js": "node\\.js|nodejs", "React": "react(?:js)?|usestate|useeffect|react hooks?", "CSS": "css|tailwind",
  "UI design": "ui|ux|mockups?|layout|design system", "Accessibility": "accessibility|aria",
  "VS Code extensions": "vs ?code|webviews?|vsix", "Claude Code hooks": "claude(?: code)? hooks?|posttooluse|sessionstart",
  "Language models": "gpt|chatgpt|codex|llms?|sarvam|token factory|language models?", "Prompt design": "prompts?|prompting",
  "Speech recognition": "speech.to.text|stt|saaras|transcri(?:be|ption)", "Speech synthesis": "text.to.speech|tts|bulbul",
  "Streaming": "stream(?:s|ing)?", "Embeddings": "embeddings?|vector search", "Docker": "docker|containers?",
  "Git": "git|github|commits?|branches", "Python": "python|fastapi", "Regular expressions": "regex|regular expressions?",
  "Idempotency": "idempoten(?:t|cy)", "Deadlocks": "deadlock(?:s|ed)?", "Optimistic locking": "optimistic (?:locking|concurrency)",
  "Database indexes": "(?:database|composite|covering|partial|b-?tree) index(?:es)?", "Migrations": "(?:schema|database) migrations?",
  "Pagination": "paginat(?:ion|e|ed)|cursor.based", "Sharding": "shard(?:s|ing)?", "Replication": "replicas?|replication",
  "Eventual consistency": "eventual(?:ly)? consisten(?:t|cy)", "CAP theorem": "cap theorem", "Load balancing": "load.balanc(?:er|ing)",
  "Circuit breakers": "circuit.breakers?", "Exponential backoff": "(?:exponential )?backoff", "Event loop": "event loop",
  "Debouncing": "debounc(?:e|ed|ing)", "Throttling": "throttl(?:e|ed|ing)", "Memoization": "memoi[sz](?:e|ed|ation)|usememo",
  "Closures": "closures?", "Recursion": "recursi(?:on|ve)", "Garbage collection": "garbage.collect(?:or|ion)", "Memory leaks": "memory leaks?",
  "Dependency injection": "dependency injection", "State management": "state management|redux|zustand",
  "Server-side rendering": "ssr|server.side render(?:ing|ed)", "Hydration": "hydrat(?:e|ion)", "GraphQL": "graphql", "gRPC": "grpc",
  "CORS": "cors", "CSRF": "csrf", "XSS": "xss|cross.site scripting", "SQL injection": "sql injection", "Password hashing": "bcrypt|argon2|password hashing",
  "Kubernetes": "kubernetes|k8s", "CI/CD": "ci/cd|github actions", "Big O notation": "big.o|time complexity", "Binary search": "binary search",
  "Bloom filters": "bloom filters?", "RAG": "rag|retrieval.augmented",
};

// A leading dot means a file extension: "main.ts" does not make TypeScript the topic.
export const patterns = Object.entries(topics).map(([label, pattern]) => ({ label, match: new RegExp(`(?<!\\.)\\b(?:${pattern})\\b`, "i") }));

/** Whether an excerpt has these very words in it. */
export function names(label: string, text: string): boolean {
  const flat = (words: string) => words.toLowerCase().replace(/\s+/g, " ").trim();
  const escaped = flat(label).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![a-z0-9_])${escaped}(?![a-z0-9_])`).test(flat(text.replace(/^(Learner|Agent): /gm, "")));
}

/** Whether an excerpt talks about a topic, by its name or by the words the catalogue knows it by. */
export function mentions(label: string, text: string): boolean {
  const known = patterns.find((topic) => topic.label.toLowerCase() === label.toLowerCase());
  return names(label, text) || (!!known && (known.match.test(text) || mechanism(text) === known.label));
}

/** Named in almost every coding chat, so they say little about what this one is about. */
const BROAD = new Set(["API design", "Database queries", "Testing", "TypeScript", "JavaScript", "Node.js", "Python", "Git", "UI design", "Language models", "Prompt design"]);

/** Each older message counts half as much, so a topic the chat has left cannot outrank the current one. */
export function rankTopics(turns: ChatTurn[]) {
  const scores = new Map<string, number>();
  turns.slice(-8).reverse().forEach(({ who, text }, age) => {
    const inferred = mechanism(text);
    for (const { label, match } of patterns) {
      const weight = 0.5 ** age * (who === "learner" ? 2.25 : 1) * (BROAD.has(label) ? 0.5 : 1);
      if (match.test(text) || label === inferred) scores.set(label, (scores.get(label) ?? 0) + weight * (label === inferred ? 3 : 1));
    }
  });
  return [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!).slice(0, 5);
}

/** Match the behaviour, independently of tool names or the domain of the example. */
export function mechanism(text: string) {
  const reset = /\b(?:reset|restart|cancel|reschedule)\w*\b.{0,32}\b(?:timer|timeout|delay)\b/i;
  const quiet = /\b(?:silence|inactivity|quiet period|pause in|stops? (?:typing|scrolling)|(?:typing|scrolling|events?|input) stops?)\b/i;
  const repeated = /\b(?:each|every|another|new|last) (?:\w+ )?(?:event|input|change|keystroke|keypress|call|update|click)\b/i;
  const stream = /\b(?:typing|scrolling|events?|keystrokes?|inputs?|clicks?|updates?)\b/i;
  const expiry = /\b(?:sessions?|tokens?|log(?:ged)?.?(?:in|out)|sign(?:ed)?.?(?:in|out)|expir\w*)\b/i;
  if ((reset.test(text) && !expiry.test(text) && (quiet.test(text) || repeated.test(text))) ||
      (quiet.test(text) && stream.test(text) && /\b(?:wait|only|until|after)\b/i.test(text))) return "Debouncing";
  if (/\b(?:operation|request|transaction|deduplication|idempotency)[ _-]?(?:id|identifier|key)\b/i.test(text) &&
      /\b(?:duplicat\w*|retries|retry|replay\w*|repeated)\b/i.test(text) &&
      /\b(?:return|reuse|store|save|ignore|reject|skip|prevent|avoid)\w*\b/i.test(text)) return "Idempotency";
}
