/** Calls every Sarvam product Halo uses, once, with a real key. Costs well under one rupee. */
import { SarvamClient } from "../src/sarvam/client";

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error("Set SARVAM_API_KEY first.");
  process.exit(1);
}
const sarvam = new SarvamClient({ apiKey });
let failed = false;

async function step<T>(name: string, run: () => Promise<T>, show: (value: T) => string): Promise<T | undefined> {
  const start = performance.now();
  try {
    const value = await run();
    console.log(`ok    ${name}  ${Math.round(performance.now() - start)} ms\n      ${show(value)}`);
    return value;
  } catch (error) {
    failed = true;
    console.log(`FAIL  ${name}\n      ${(error as Error).message}`);
    return undefined;
  }
}

const line = "Loop में findUnique हर order के लिए एक अलग query चलाता है।";
void main();

async function main() {
  await step("Sarvam 105B", () => sarvam.chat([{ role: "user", content: "एक वाक्य में बताओ: loop क्या होता है?" }]), String);
  await step("Token Factory", () => sarvam.write([{ role: "user", content: "In one sentence: what is a race condition?" }]), String);
  await step(
    "Prism",
    () => sarvam.choose({ question: "What is 1 + 100?", learner_answer: "ek sau ek" }, "Is the learner's answer right?", { correct: "Right", incorrect: "Wrong" }),
    (v) => `${v.choice} (${v.confidence.toFixed(2)})`,
  );
  await step("Transliterate", () => sarvam.toRoman(line), String);
  const audio = await step("Bulbul", () => sarvam.speak(line, "hi-IN"), (v) => `${Math.round(v.length * 0.75 / 1024)} KB of audio`);
  if (audio) await step("Saaras", () => sarvam.transcribe(Buffer.from(audio, "base64"), "hi-IN", ["findUnique", "order", "query"]), String);
  process.exit(failed ? 1 : 0);
}
