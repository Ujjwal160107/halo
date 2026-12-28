import { CHAT, PATHS, PRISM, SARVAM_URL, SPEECH_LIMIT, VOICE, WRITE } from "../src/sarvam/client";
import { RECORDING_LIMIT_SECONDS } from "../src/shared/view";
import { personAt, type Verdict } from "./limits";

export interface Proxy {
  apiKey: string;
  take(person: string, cost: number): Promise<Verdict>;
  send?: typeof fetch;
}

const JSON_LIMIT = 100_000;
/** 16 kHz, 16-bit audio, with room for the form around it. */
const AUDIO_LIMIT = (RECORDING_LIMIT_SECONDS + 5) * 32_000;

/** Rupees, from docs.sarvam.ai/api/getting-started/pricing. Set high, so the limits stop before the credits do. */
const PER_CHARACTER = 2 / 1000;
const RECORDING = 0.49;
const TOKENS: Record<string, { input: number; output: number }> = {
  [CHAT.model]: { input: 10 / 1e6, output: 25 / 1e6 },
  [WRITE.model]: { input: 126 / 1e6, output: 390 / 1e6 },
  [PRISM]: { input: 4 / 1e6, output: 0 },
};

/** The most a request can cost. A token is at least three bytes on average, in English or Hindi. */
function costOf(path: string, body: any, size: number): number {
  if (path === PATHS.transcribe) return RECORDING;
  if (path === PATHS.toRoman) return body.input.length * PER_CHARACTER;
  if (path === PATHS.speak) return body.text.length * PER_CHARACTER;
  const { input, output } = TOKENS[body.model]!;
  return (size / 3) * input + (body.max_tokens ?? 0) * output;
}

const has = (body: any, ...keys: string[]) => Object.keys(body).every((key) => keys.includes(key));

/** Only the requests Halo itself makes, so the key is not a free pass to every Sarvam model. */
const ALLOWED: Record<string, (body: any) => boolean> = {
  [PATHS.complete]: (body) =>
    has(body, "model", "messages", "temperature", "max_tokens", "reasoning_effort") &&
    Array.isArray(body.messages) &&
    [CHAT, WRITE].some(({ model, max_tokens }) => body.model === model && body.max_tokens > 0 && body.max_tokens <= max_tokens),
  [PATHS.choose]: (body) => has(body, "model", "state", "questions") && body.model === PRISM && Object.keys(body.questions ?? {}).length === 1,
  [PATHS.toRoman]: (body) => has(body, "input", "source_language_code", "target_language_code") && typeof body.input === "string" && body.input.length <= SPEECH_LIMIT,
  [PATHS.speak]: (body) =>
    has(body, "text", "language_code", "model", "output_audio_codec", "enable_preprocessing") &&
    body.model === VOICE && typeof body.text === "string" && body.text.length <= SPEECH_LIMIT,
};

const refuse = (status: number, message: string) => Response.json({ error: { message } }, { status });

/** Passes Halo's requests on to Sarvam with the shared key. Saves and logs nothing that was sent. */
export async function handle(request: Request, { apiKey, take, send = fetch }: Proxy): Promise<Response> {
  const path = new URL(request.url).pathname;
  const audio = path === PATHS.transcribe;
  if (request.method !== "POST" || (!audio && !Object.hasOwn(ALLOWED, path))) return refuse(404, "Not found");

  const size = Number(request.headers.get("content-length"));
  if (!size) return refuse(411, "Say how long the request is");
  if (size > (audio ? AUDIO_LIMIT : JSON_LIMIT)) return refuse(413, "Too large");
  const type = request.headers.get("content-type") ?? "";
  const body = await request.arrayBuffer();
  const asked = audio ? undefined : read(body);
  if (audio ? !type.startsWith("multipart/form-data") : !asked || !ALLOWED[path]!(asked)) return refuse(400, "Not a request Halo makes");

  // Set by Cloudflare. A caller cannot choose it.
  const verdict = await take(personAt(request.headers.get("cf-connecting-ip") ?? "unknown"), costOf(path, asked, size));
  // Halo tries a 429 again by itself. It answers a 402 by offering to add a key.
  if (verdict === "slow-down") return refuse(429, "Too many requests this minute");
  if (verdict === "used-up") return refuse(402, "Today's free lessons are used up");

  let response: Response;
  try {
    response = await send(SARVAM_URL + path, {
      method: "POST",
      body,
      headers: { "content-type": type, "api-subscription-key": apiKey },
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return refuse(503, "Could not reach Sarvam");
  }
  if (response.ok) return new Response(response.body, { headers: { "content-type": "application/json" } });
  await response.body?.cancel();
  // The learner cannot fix our key, so it must not look like a problem with theirs.
  const status = response.status === 401 || response.status === 403 ? 503 : response.status;
  return refuse(status, `Sarvam answered ${response.status}`);
}

function read(bytes: ArrayBuffer): any {
  try {
    const body = JSON.parse(new TextDecoder().decode(bytes));
    return typeof body === "object" ? body : undefined;
  } catch {
    return undefined;
  }
}
