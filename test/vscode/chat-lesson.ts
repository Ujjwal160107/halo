import assert from "node:assert/strict";
import { appendFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as vscode from "vscode";
import type { HaloApi } from "../../src/extension/extension";
import { fakeSarvam } from "../fake-sarvam";
import { until } from "./until";

const QUIZ = { question: "An edit skips the cache. What do readers see?", options: ["The old menu", "The new menu"], correct: 0, reason: "The copy is old." };
const LESSON = {
  what: "A cache keeps a copy.", why: "Reading it each time is slow.", how: "The first request makes the copy. The rest read it.",
  practice: "Remove the copy after an edit.", tradeoff: "A copy can be old.", quiz: QUIZ,
};

/** The whole path a learner takes from a saved Claude chat, with only Sarvam's side of the network replaced. */
export async function teachesFromChat(halo: HaloApi, root: string): Promise<void> {
  const service = await fakeSarvam();
  /** No two sentences are the same, or one clip would do for both. */
  let sentences = 0;
  const say = (content: string) => ({ choices: [{ message: { content } }] });
  service.replies["/v2/chat/completions"] = ({ model, messages }: { model: string; messages: { content: string }[] }) => {
    if (messages[0]!.content.includes("Name up to three")) {
      const topic = messages[1]!.content.includes("jitter") ? "Exponential backoff" : "Caching";
      return say(JSON.stringify([{ topic, quote: topic === "Caching" ? "cache the menu for ten minutes" : "backoff with jitter after a failure" }]));
    }
    const numbered = messages[1]!.content.match(/^\[\d+\]/gm);
    if (numbered && messages[1]!.content.includes(QUIZ.question)) {
      return say("[1] क्या दिखेगा?\n[2] पुरानी copy है।\n[3] Old menu\n[4] New menu");
    }
    if (numbered) return say(numbered.map((n) => `${n} यह cache की copy है, ${"हाँ ".repeat(++sentences)}।`).join("\n"));
    const menu = messages[1]!.content.match(/<text>((?:Old|New) menu)<\/text>/);
    if (menu) return say(menu[1]!);
    if (model !== "glm5.3") return say("Roman");
    return say(messages[0]!.content.includes("Return only JSON") ? JSON.stringify(LESSON) : "The copy goes, and the next request makes a new one.");
  };
  const window = vscode.window as unknown as Record<string, unknown>;
  const real = { ask: window.showInformationMessage, box: window.createInputBox };
  process.env.HALO_FREE_URL = service.url;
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
    assert.equal(halo.state()!.freeAccess, "offered");
    assert.equal(halo.state()!.hasKey, false, "nothing is sent before the learner starts");
    await halo.send({ type: "addKey" });
    assert.equal(halo.state()!.freeAccess, "on");
    await writeFile(log, row("user", "The menu page is slow") + row("assistant", "We could cache the menu for ten minutes."));
    await until("AI topics from a new Claude chat", () => chat()?.finding === "ai" && chat()!.selected === `claude/${session}` && labels()[0] === "Caching");

    const target = { id: chat()!.selected, topic: "Caching" };
    await halo.send({ type: "explainTopic", ...target });
    const answer = await until("the lesson", () => chat()?.answer);
    assert.equal(answer.split("\n\n").length, 4);
    await until("the lesson to be read aloud", () => service.calls.some((c) => c.path === "/text-to-speech"));
    assert.match(service.calls.find((c) => c.path === "/text-to-speech")!.body, /यह cache की copy है/, "Bulbul reads Devanagari");
    const speechCalls = () => service.calls.filter((c) => c.path === "/text-to-speech").length;
    // Nobody has clicked in this window, so the real panel may not play sound. It says so, and nothing more is paid for.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.equal(speechCalls(), 1, "one paragraph");
    const listen = (index: number) => halo.send({ type: "hearTopic", ...target, index });
    for (let playing = 1; playing <= 4; playing++) {
      await listen(0);
      // Voices are numbered from 1, and the panel already refused the first.
      const voice = playing + 1;
      // In place of the panel, which reports each clip it plays.
      for (let part = 0; part < playing; part++) await halo.send({ type: "clipPlaying", voice, part });
      assert.equal(speechCalls(), Math.min(playing + 1, 4), "the next paragraph, and no more after the last");
    }

    // Claude carries on while the learner is reading.
    await appendFile(log, row("user", "And when the bank is down?") + row("assistant", "Use backoff with jitter after a failure."));
    await until("the new topic beside the open lesson", () => labels().includes("Exponential backoff"));
    assert.equal(chat()!.answer, answer, "the lesson stays open");
    assert.deepEqual(chat()!.fresh, ["Exponential backoff"]);

    await halo.send({ type: "askTopic", ...target, text: "What happens after ten minutes?" });
    assert.equal(chat()!.study!.replies.length, 1, JSON.stringify(chat()!.study!.problem));
    await halo.send({ type: "quizTopic", ...target });
    assert.equal(chat()!.study!.quiz?.correct, 0, JSON.stringify(chat()!.study!.problem));
    const quizId = chat()!.study!.quiz!.quizId!;
    assert.ok(quizId);
    const beforeQuiz = halo.state()!.progress;
    const pick = (index: number) => halo.send({ type: "pickQuiz", quizId, index });
    await Promise.all([pick(1), pick(0)]);
    assert.deepEqual(halo.state()!.progress, [...beforeQuiz, { title: "Caching", status: "met" }]);
    assert.deepEqual(chat()!.study!.quiz!.picked, { index: 1, right: false });
    assert.equal(chat()!.answer, answer);
    const warning = window.showWarningMessage;
    try {
      window.showWarningMessage = async () => undefined;
      await vscode.commands.executeCommand("halo.forgetChatTopics");
      assert.equal(halo.state()!.progress.at(-1)?.title, "Caching");
      window.showWarningMessage = async (_: string, options: { modal: boolean }, yes: string) => {
        assert.equal(options.modal, true);
        return yes;
      };
      await vscode.commands.executeCommand("halo.forgetChatTopics");
      await pick(0);
      assert.deepEqual(halo.state()!.progress, beforeQuiz);
      assert.equal(chat()!.answer, answer);
    } finally {
      window.showWarningMessage = warning;
    }
    await halo.send({ type: "hearTopic", ...target, index: 1 });
    assert.equal(chat()!.study!.problem, undefined);

    service.fail("/v2/chat/completions", 400, 1);
    await halo.send({ type: "askTopic", ...target, text: "What could go wrong?" });
    assert.deepEqual(chat()!.study!.problem, { kind: "question", reason: "rejected" });
    const paid = speechCalls();
    await listen(0);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.equal(speechCalls(), paid, "a replay costs nothing");

    const spoken = speechCalls();
    const muting = halo.send({ type: "speakReplies", on: false });
    assert.equal(halo.state()!.speakReplies, false, "muting does not wait for the setting to be saved");
    await muting;
    await halo.send({ type: "askTopic", ...target, text: "And after an edit?" });
    assert.equal(speechCalls(), spoken, "reading only stays silent");

    service.fail("/text-to-speech", 400, 1);
    await listen(2);
    assert.deepEqual(chat()!.study!.problem, { kind: "voice", reason: "rejected" });
    const before = speechCalls();
    await Promise.all([listen(2), listen(2)]);
    assert.equal(chat()!.study!.problem, undefined);
    assert.equal(speechCalls(), before + 1, "two presses while loading only request one clip");

    // A spoken question, with a script in place of the recorder.
    const path = process.env.PATH;
    const tools = await mkdtemp(join(tmpdir(), "halo-mic-"));
    for (const name of ["sox", "arecord"]) await writeFile(join(tools, name), `#!/bin/sh\nhead -c 64000 /dev/zero\ntouch "${tools}/ready"\nexec sleep 30\n`, { mode: 0o755 });
    process.env.PATH = `${tools}:${path}`;
    service.replies["/speech-to-text"] = { transcript: "Who clears the cache?" };
    try {
      const mic = () => halo.send({ type: "micTopic", ...target });
      // A lesson is open, so the topics are folded away. The real panel does not let the microphone stay on there.
      assert.ok(halo.state()!.lesson);
      await mic();
      await until("the panel to close a microphone that is out of sight", () => !chat()!.study!.mic);
      while (halo.state()!.lesson) await halo.send({ type: "next", id: halo.state()!.lesson!.id });
      await mic();
      assert.equal(chat()!.study!.mic, "opening", "nothing is heard yet");
      await until("sound to arrive", () => chat()!.study!.mic === "listening");
      await until("all of it", () => existsSync(join(tools, "ready")));
      await new Promise((resolve) => setTimeout(resolve, 200));
      await mic();
      assert.equal(chat()!.study!.replies.at(-1)!.question, "Who clears the cache?", JSON.stringify(chat()!.study!.problem));
      const heard = () => service.calls.filter((c) => c.path === "/speech-to-text").length;
      assert.equal(heard(), 1);
      await mic();
      await halo.send({ type: "stopTopic", ...target });
      assert.equal(chat()!.study!.mic, undefined, "folding the topics closes it");
      await mic();
      await vscode.commands.executeCommand("workbench.action.closeSidebar");
      await until("the microphone to close with the sidebar", () => !chat()?.study?.mic);
      await vscode.commands.executeCommand("halo.panel.focus");
      await until("the lesson after recording", () => chat()?.answer === answer);
      assert.equal(heard(), 1, "an abandoned recording is not sent");
    } finally {
      process.env.PATH = path;
    }

    // Hiding the sidebar for a moment keeps the explanation, the quiz and the answers.
    const replies = chat()!.study!.replies.length;
    await vscode.commands.executeCommand("workbench.action.closeSidebar");
    await new Promise((resolve) => setTimeout(resolve, 500));
    await vscode.commands.executeCommand("halo.panel.focus");
    await until("the lesson after the sidebar was hidden", () => chat()?.answer === answer);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.equal(chat()!.answer, answer);
    assert.equal(chat()!.study!.replies.length, replies);
    assert.equal(chat()!.study!.quiz?.correct, 0);

    // Asking for the other agent's chats still works from a hidden sidebar.
    await vscode.commands.executeCommand("workbench.action.closeSidebar");
    await new Promise((resolve) => setTimeout(resolve, 500));
    await vscode.commands.executeCommand("halo.learnFromCodex");
    await until("the Codex chats instead of the open explanation", () => !chat()?.answer);

    assert.ok(service.calls.every((c) => c.key === undefined), "free access holds no key to send");

    // Their own key comes first, and goes straight to Sarvam.
    const own = await fakeSarvam();
    process.env.HALO_SARVAM_URL = own.url;
    try {
      await vscode.commands.executeCommand("halo.setApiKey");
      await until("their own key to take over", () => halo.state()!.hasKey && halo.state()!.freeAccess === undefined);
      const before = service.calls.length;
      await until("topics to be read again", () => own.calls.length > 0);
      assert.equal(own.calls[0]!.key, "test-key");
      assert.equal(service.calls.length, before);
      // VS Code reports a saved key twice, 100 ms apart, and until then a read can return the old one.
      await new Promise((resolve) => setTimeout(resolve, 500));
      await vscode.commands.executeCommand("halo.removeApiKey");
      await until("free access again", () => halo.state()!.freeAccess === "on");
      await new Promise((resolve) => setTimeout(resolve, 500));
      assert.equal(halo.state()!.freeAccess, "on");
    } finally {
      delete process.env.HALO_SARVAM_URL;
      await own.close();
    }
    await vscode.commands.executeCommand("halo.stopFree");
    assert.equal(halo.state()!.hasKey, false);
  } finally {
    await vscode.commands.executeCommand("halo.stopFree");
    await vscode.commands.executeCommand("halo.disconnectClaude");
    window.showInformationMessage = real.ask;
    window.createInputBox = real.box;
    delete process.env.HALO_FREE_URL;
    await service.close();
  }
}
