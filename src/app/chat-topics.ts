import type { Language } from "../shared/view";
import { STYLE, toLine, type Sarvam } from "./mentor";

// Only these public labels can leave the machine. Never use transcript text as a prompt.
const topics: Record<string, string> = {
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
  "Node.js": "node\\.js|nodejs", "React": "react(?:js)?|usestate|useeffect", "CSS": "css|tailwind",
  "UI design": "ui|ux|mockups?|layout|design system", "Accessibility": "accessibility|aria",
  "VS Code extensions": "vs ?code|webviews?|vsix", "Claude Code hooks": "hooks?|posttooluse",
  "Language models": "gpt|chatgpt|codex|llms?|sarvam|token factory|language models?", "Prompt design": "prompts?|prompting",
  "Speech recognition": "speech.to.text|stt|saaras|transcri(?:be|ption)", "Speech synthesis": "text.to.speech|tts|bulbul",
  "Streaming": "stream(?:s|ing)?", "Embeddings": "embeddings?|vector search", "Docker": "docker|containers?",
  "Git": "git|github|commits?|branches", "Python": "python|fastapi", "Regular expressions": "regex|regular expressions?",
};
const patterns = Object.entries(topics).map(([label, pattern]) => ({ label, match: new RegExp(`\\b(?:${pattern})\\b`, "i") }));

export function chatTopics(jsonl: string, project: string, id: string) {
  const turns: string[] = [];
  let title = "";
  for (const line of jsonl.split("\n")) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event?.sessionId !== id || event.isSidechain || event.isMeta) continue;
    if (event.type === "custom-title" && typeof event.customTitle === "string") title = event.customTitle;
    if (event.cwd !== project || !["assistant", "user"].includes(event.type)) continue;
    const body = event.message?.content;
    const text = typeof body === "string" ? body : Array.isArray(body)
      ? body.filter(b => b?.type === "text" && typeof b.text === "string").map(b => b.text).join(" ") : "";
    if (text.trim()) turns.push(text.slice(-4000));
  }
  return { title, labels: rankTopics(turns) };
}

export function rankTopics(turns: string[]) {
  const scores = new Map<string, number>();
  turns.slice(-12).reverse().forEach((turn, i) => {
    for (const { label, match } of patterns) {
      if (match.test(turn)) scores.set(label, (scores.get(label) ?? 0) + 12 - i);
    }
  });
  const labels = [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!).slice(0, 5);
  return labels;
}

export async function explainTopic(client: Sarvam, language: Language, topic: string, labels: string[]) {
  const safe = labels.filter(label => Object.hasOwn(topics, label));
  if (!safe.includes(topic)) throw new Error("Unknown topic");
  const related = safe.find(label => label !== topic);
  const guidance = ["Redis", "Cache expiry", "Caching"].includes(topic)
    ? "Redis expiration removes access to the cached value. Only application logic can fetch and refill it on a later cache miss."
    : topic === "Language models"
      ? "Explain next-token prediction. A token can be part of a word or punctuation. For example, after console. the model might suggest log or error. Ask which becomes more likely if the previous comment says report an error. Never imply a guaranteed prediction."
      : "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const reply = await client.chat([
      { role: "system", content: `${STYLE[language]} Explain only the selected concept to a beginner in three short sentences. Give one concrete example. Use the optional context only if helpful. Do not teach a separate concept. Never claim to have seen their code. End with a prediction question. Plain text. ${guidance}` },
      { role: "user", content: `Selected: ${topic}. Optional context: ${related ?? "none"}.` },
    ]);
    const { choice, confidence } = await client.choose(
      { topic, reply, guidance },
      "Check the technical claims in this beginner explanation. Reject any invented automatic behavior or contradiction of the guidance.",
      { right: "The explanation is accurate and answers the topic.", wrong: "An explanation is wrong, misleading or unrelated." },
    );
    if (choice === "right" && confidence >= 0.8) return (await toLine(client, reply, language)).text;
  }
  throw new Error("No verified explanation");
}
