import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

export interface Call {
  path: string;
  key: string | undefined;
  contentType: string;
  body: string;
}

/** A reply, or a function of the request body. */
const REPLIES: Record<string, unknown> = {
  "/v2/chat/completions": { choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "बिल्कुल सही। Loop में `findUnique` हर order के लिए चलता है, इसलिए 101 queries।" } }] },
  // Prism grades answers, and checks what a model wrote. Here it approves of everything.
  "/v2/systemone": (body: any) => {
    const criteria = body.questions.answer.criteria;
    const choice = ["correct", "sound", "right"].find((option) => option in criteria);
    return { model: "sarvam-prism", answers: { answer: { type: "choice", choice, confidence: 0.9, probabilities: {} } }, usage: {} };
  },
  "/speech-to-text": { request_id: "r", transcript: "पहले एक, फिर हर order के लिए एक और। तो 101?", language_code: "hi-IN" },
  "/transliterate": { request_id: "r", transliterated_text: "Bilkul sahi. Loop mein findUnique har order ke liye chalta hai, isliye 101 queries.", source_language_code: "hi-IN" },
  "/text-to-speech": { request_id: "r", audios: ["UklGRg=="] },
};

/** Speaks the documented contracts, so request shapes are tested without a key. */
export async function fakeSarvam() {
  const calls: Call[] = [];
  const failures: { path: string; status: number; times: number }[] = [];
  const replies = { ...REPLIES };
  const server = createServer(async (request: IncomingMessage, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const path = request.url!;
    calls.push({
      path,
      key: request.headers["api-subscription-key"] as string | undefined,
      contentType: request.headers["content-type"] ?? "",
      body: Buffer.concat(chunks).toString("utf8"),
    });
    const failure = failures.find((f) => f.path === path && f.times > 0);
    if (failure) failure.times--;
    const reply = replies[path];
    response.writeHead(failure?.status ?? 200, { "content-type": "application/json" });
    response.end(JSON.stringify(failure ? { error: { message: "no", code: "x" } } : typeof reply === "function" ? reply(JSON.parse(calls.at(-1)!.body)) : reply));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls,
    replies,
    fail: (path: string, status: number, times = 99) => failures.push({ path, status, times }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
