import assert from "node:assert/strict";
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as vscode from "vscode";
import type { HaloApi } from "../../src/extension/extension";
import { fakeSarvam } from "../fake-sarvam";
import { until } from "./until";

const QUIZ = { question: "एक edit cache को छोड़ दे तो क्या दिखेगा?", options: ["पुराना menu", "नया menu"], correct: 0, reason: "Copy अभी पुरानी है।" };
const LESSON = {
  what: "Caching यानी data की copy पास रखना।", why: "हर बार पढ़ना slow है।", how: "पहली request copy बनाती है। बाकी copy पढ़ती हैं।",
  practice: "Edit के बाद copy हटाओ।", tradeoff: "Copy पुरानी हो सकती है।", quiz: QUIZ,
};

/** The whole path a learner takes from a saved Claude chat, with only Sarvam's side of the network replaced. */
export async function teachesFromChat(halo: HaloApi, root: string): Promise<void> {
  const service = await fakeSarvam();
  const say = (content: string) => ({ choices: [{ message: { content } }] });
  service.replies["/v2/chat/completions"] = ({ model, messages }: { model: string; messages: { content: string }[] }) => {
    if (messages[0]!.content.includes("Name up to three")) {
      const topic = messages[1]!.content.includes("jitter") ? "Exponential backoff" : "Caching";
      return say(JSON.stringify([{ topic, quote: topic === "Caching" ? "cache the menu for ten minutes" : "backoff with jitter after a failure" }]));
    }
    if (model !== "glm5.3") return say("Roman");
    return say(messages[0]!.content.includes("Return only JSON") ? JSON.stringify(LESSON) : "Copy हट जाती है, फिर नई बनती है।");
  };
  const window = vscode.window as unknown as Record<string, unknown>;
  const real = { ask: window.showInformationMessage, box: window.createInputBox };
  process.env.HALO_SARVAM_URL = service.url;
  // A test cannot type into native dialogs, so it answers in their place.
  window.showInformationMessage = async (_message: string, _options: unknown, yes: string) => yes;
  window.createInputBox = () => {
    let accept = () => {};
    return { value: "test-key", onDidTriggerButton() {}, onDidChangeValue() {}, onDidHide() {}, hide() {}, onDidAccept: (done: () => void) => (accept = done), show: () => accept() };
  };
  const chat = () => {
    const state = halo.state()?.chat;
    return state?.status === "ready" ? state : undefined;
  };
  const labels = () => chat()?.chats.find((c) => c.id === chat()!.selected)?.labels ?? [];
  try {
    await halo.connectClaude();
    const session = "0a234567-1234-1234-1234-0123456789ab";
    const folder = join(process.env.CLAUDE_CONFIG_DIR!, "projects", root.replace(/[^a-zA-Z0-9]/g, "-"));
    const log = join(folder, `${session}.jsonl`);
    const row = (type: "user" | "assistant", text: string) =>
      JSON.stringify({ type, sessionId: session, cwd: root, timestamp: new Date().toISOString(), message: { role: type, content: [{ type: "text", text }] } }) + "\n";
    await mkdir(folder, { recursive: true });
    await vscode.commands.executeCommand("halo.panel.focus");
    await vscode.commands.executeCommand("halo.setApiKey");
    await writeFile(log, row("user", "The menu page is slow") + row("assistant", "We could cache the menu for ten minutes."));
    await until("AI topics from a new Claude chat", () => chat()?.finding === "ai" && chat()!.selected === `claude/${session}` && labels()[0] === "Caching");

    const target = { id: chat()!.selected, topic: "Caching" };
    await halo.send({ type: "explainTopic", ...target });
    const answer = await until("the lesson", () => chat()?.answer);
    assert.equal(answer.split("\n\n").length, 4);
    await until("the lesson to be read aloud", () => service.calls.some((c) => c.path === "/text-to-speech"));
    assert.match(service.calls.find((c) => c.path === "/text-to-speech")!.body, /Caching यानी/, "Bulbul reads Devanagari");

    // Claude carries on while the learner is reading.
    await appendFile(log, row("user", "And when the bank is down?") + row("assistant", "Use backoff with jitter after a failure."));
    await until("the new topic beside the open lesson", () => labels().includes("Exponential backoff"));
    assert.equal(chat()!.answer, answer, "the lesson stays open");

    await halo.send({ type: "askTopic", ...target, text: "What happens after ten minutes?" });
    assert.equal(chat()!.study!.replies.length, 1, String(chat()!.study!.failure));
    await halo.send({ type: "quizTopic", ...target });
    assert.equal(chat()!.study!.quiz?.correct, 0, String(chat()!.study!.failure));
    await halo.send({ type: "hearTopic", ...target, index: 1 });
    assert.equal(chat()!.study!.voiceFailure, undefined);
    const spoken = service.calls.filter((c) => c.path === "/text-to-speech").length;
    await halo.send({ type: "speakReplies", on: false });
    await halo.send({ type: "askTopic", ...target, text: "And after an edit?" });
    assert.equal(service.calls.filter((c) => c.path === "/text-to-speech").length, spoken, "reading only stays silent");
  } finally {
    await vscode.commands.executeCommand("halo.removeApiKey");
    await vscode.commands.executeCommand("halo.disconnectClaude");
    window.showInformationMessage = real.ask;
    window.createInputBox = real.box;
    delete process.env.HALO_SARVAM_URL;
    await service.close();
  }
}
