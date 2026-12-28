import type { SarvamFailure } from "../shared/view";

export class SarvamError extends Error {
  constructor(
    readonly failure: SarvamFailure,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "SarvamError";
  }
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** What Halo asks Sarvam for. Halo's own server (server/proxy.ts) lets nothing else through. */
export const PATHS = {
  complete: "/v2/chat/completions",
  choose: "/v2/systemone",
  transcribe: "/speech-to-text",
  toRoman: "/transliterate",
  speak: "/text-to-speech",
} as const;
export const CHAT = { model: "sarvam-105b-conversations", max_tokens: 2000 };
export const WRITE = { model: "glm5.3", max_tokens: 5000 };
export const PRISM = "sarvam-prism";
export const VOICE = "bulbul:v4-flash";
export const SPEECH_LIMIT = 2500;

export interface SarvamOptions {
  /** Left out when `baseUrl` is Halo's own server, which adds its own. */
  apiKey?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
}

export const SARVAM_URL = "https://api.sarvam.ai";
const RETRY = new Set([429, 502, 503]);

/** A `fetch` that asks for permission before every attempt, so a retry cannot send what is no longer allowed. */
export const guarded = (allowed: () => boolean, send: typeof fetch = fetch): typeof fetch => async (url, init) => {
  if (!allowed()) throw new Error("No longer allowed");
  return send(url, init);
};

/** Thin wrapper over the documented HTTP contracts. Knows nothing about lessons. */
export class SarvamClient {
  constructor(private readonly options: SarvamOptions) {}

  /** The conversations variant never pauses to reason, which keeps a spoken reply quick. */
  chat(messages: ChatMessage[]): Promise<string> {
    return this.complete({ ...CHAT, messages, temperature: 0.4 });
  }

  /** A Token Factory model that thinks first. Slower, but right far more often about what code does. */
  write(messages: ChatMessage[]): Promise<string> {
    return this.complete({ ...WRITE, messages, reasoning_effort: "low" });
  }

  private async complete(request: { model: string; [option: string]: unknown }): Promise<string> {
    const body = await this.json(PATHS.complete, request);
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) throw new SarvamError("rejected", `${request.model} sent an empty reply`);
    return content.trim();
  }

  /** Prism picks one option and says how sure it is. */
  async choose(state: unknown, instructions: string, criteria: Record<string, string>): Promise<{ choice: string; confidence: number }> {
    const body = await this.json(PATHS.choose, {
      model: PRISM,
      state,
      questions: { answer: { type: "choice", instructions, criteria } },
    });
    const answer = body?.answers?.answer;
    if (typeof answer?.choice !== "string" || !(answer.choice in criteria)) {
      throw new SarvamError("rejected", "Prism sent an unexpected answer");
    }
    return { choice: answer.choice, confidence: Number(answer.confidence) || 0 };
  }

  async transcribe(wav: Uint8Array, language: "hi-IN" | "en-IN", keyterms: string[]): Promise<string> {
    const form = new FormData();
    form.set("file", new Blob([wav as Uint8Array<ArrayBuffer>], { type: "audio/wav" }), "answer.wav");
    form.set("model", "saaras:v4");
    form.set("mode", language === "hi-IN" ? "codemix" : "transcribe");
    form.set("language_code", language);
    const terms = keyterms.filter((term) => term.length <= 64).slice(0, 50);
    if (terms.length > 0) form.set("keyterms", JSON.stringify(terms));
    const body = await this.request(PATHS.transcribe, { body: form });
    if (typeof body?.transcript !== "string") throw new SarvamError("rejected", "Saaras sent no transcript");
    return body.transcript.trim();
  }

  async toRoman(devanagari: string): Promise<string> {
    const body = await this.json(PATHS.toRoman, {
      input: devanagari,
      source_language_code: "hi-IN",
      target_language_code: "en-IN",
    });
    if (typeof body?.transliterated_text !== "string") throw new SarvamError("rejected", "No transliteration returned");
    return body.transliterated_text.trim();
  }

  /** Returns base64 WAV. */
  async speak(text: string, language: "hi-IN" | "en-IN"): Promise<string> {
    const body = await this.json(PATHS.speak, {
      text: text.slice(0, SPEECH_LIMIT),
      language_code: language,
      model: VOICE,
      output_audio_codec: "wav",
      enable_preprocessing: true,
    });
    const audio = body?.audios?.[0];
    if (typeof audio !== "string") throw new SarvamError("rejected", "Bulbul sent no audio");
    return audio;
  }

  private json(path: string, body: unknown): Promise<any> {
    return this.request(path, { body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  }

  private async request(path: string, init: { body: FormData | string; headers?: Record<string, string> }): Promise<any> {
    const send = this.options.fetch ?? fetch;
    const url = (this.options.baseUrl ?? SARVAM_URL) + path;
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await send(url, {
          method: "POST",
          body: init.body,
          headers: { ...init.headers, ...(this.options.apiKey && { "api-subscription-key": this.options.apiKey }) },
          signal: AbortSignal.timeout(this.options.timeoutMs ?? 20_000),
        });
      } catch (cause) {
        throw new SarvamError("offline", `Could not reach Sarvam: ${(cause as Error).message}`);
      }
      if (response.ok) {
        return response.json().catch(() => {
          throw new SarvamError("rejected", "Sarvam sent a reply that is not JSON");
        });
      }
      if (RETRY.has(response.status) && attempt === 0) {
        await response.body?.cancel();
        await new Promise((resolve) => setTimeout(resolve, this.options.retryDelayMs ?? 800));
        continue;
      }
      throw await toError(response);
    }
  }
}

async function toError(response: Response): Promise<SarvamError> {
  const body: any = await response.json().catch(() => undefined);
  const message = body?.error?.message ?? `HTTP ${response.status}`;
  const failure: SarvamFailure =
    response.status === 401 || response.status === 403 ? "key"
    : response.status === 402 ? "credits"
    : response.status === 429 || response.status >= 500 ? "busy"
    : "rejected";
  return new SarvamError(failure, message, response.status);
}
