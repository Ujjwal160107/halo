import { describe, expect, it } from "vitest";
import { STRINGS } from "../src/webview/strings";
import { chatName, chatTime, screenFor } from "../src/webview/topic-state";

const now = new Date(2026, 11, 26, 18, 0).getTime();
const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 5).getTime();

describe("chat topics", () => {
  it("shows only the time for a chat from today, and the date for an older one", () => {
    expect(chatTime(at(26, 16), now)).toMatch(/^4:05\s?pm$/i);
    expect(chatTime(at(25, 16), now)).toMatch(/25 Dec.*4:05\s?pm/i);
  });

  it("names a chat with its source, two topics and a time", () => {
    const name = chatName({ id: "claude/x", source: "claude", modified: at(26, 16), labels: ["OAuth", "Sessions", "Cookies"] }, now);
    expect(name).toMatch(/^Claude Code · OAuth, Sessions · 4:05/);
    expect(name).not.toContain("Cookies");
  });

  it("works out one screen from a snapshot", () => {
    const chat = { id: "codex/demo", source: "codex" as const, modified: now, labels: ["Redis"] };
    const ready = { status: "ready" as const, selected: chat.id, match: "recent" as const, chats: [chat] };
    expect(screenFor({ status: "empty" })).toEqual({ kind: "empty" });
    expect(screenFor(ready)).toMatchObject({ kind: "topics", chat, request: undefined });
    expect(screenFor({ ...ready, topic: "Redis" })).toMatchObject({ request: { topic: "Redis", status: "waiting" } });
    expect(screenFor({ ...ready, topic: "Redis", answer: "A cache." })).toMatchObject({ request: { status: "answered", answer: "A cache." } });
    expect(screenFor({ ...ready, topic: "Redis", error: "offline" })).toMatchObject({ request: { status: "failed", error: "offline" } });
  });

  it("does not claim there are no topics when the selected chat is missing", () => {
    expect(screenFor({ status: "ready", selected: "gone", match: "recent", chats: [] })).toEqual({ kind: "failed" });
  });

  it("explains every documented failure in both languages", () => {
    for (const { topics } of Object.values(STRINGS)) {
      expect(Object.keys(topics.errors).sort()).toEqual(["busy", "credits", "key", "offline", "rejected"]);
    }
  });

  it("never calls a recent fallback the active chat", () => {
    for (const { topics } of Object.values(STRINGS)) expect(topics.match.recent).not.toMatch(/active|current|open/i);
  });
});
