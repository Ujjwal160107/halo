import { beforeEach, expect, it, vi } from "vitest";
import * as vscode from "vscode";
import { TopicConsent } from "../src/extension/key-prompt";
import { EXCERPT_LIMIT } from "../src/shared/view";

vi.mock("vscode", () => ({ workspace: { isTrusted: true }, window: { showInformationMessage: vi.fn() } }));
const ask = vi.mocked(vscode.window.showInformationMessage);
beforeEach(() => {
  ask.mockReset();
  Object.assign(vscode.workspace, { isTrusted: true });
});

function consent(previous?: boolean | number) {
  const saved = new Map<string, unknown>([["dynamicTopics", previous]]);
  return new TopicConsent({
    keys: () => [...saved.keys()],
    get: key => saved.get(key),
    update: async (key, value) => { saved.set(key, value); },
  } as vscode.Memento);
}

it.each(["Yes", "No", undefined])("remembers %s even when two triggers overlap", async answer => {
  const topics = consent();
  ask.mockResolvedValue(answer as never);
  await Promise.all([topics.ask(true), topics.ask(true)]);
  await topics.ask(true);
  expect(topics.enabled).toBe(answer === "Yes");
  expect(ask).toHaveBeenCalledTimes(1);
  expect(ask).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
    modal: true, detail: expect.stringMatching(/redacted.*Sarvam/),
  }), "Yes", "No");
});

it.each([EXCERPT_LIMIT, false])("honours an existing decision of %s", async previous => {
  const topics = consent(previous);
  await topics.ask(true);
  expect(topics.enabled).toBe(previous !== false);
  await topics.disable();
  await topics.ask(true);
  expect(ask).not.toHaveBeenCalled();
  ask.mockResolvedValue("Yes" as never);
  await topics.ask(true, true);
  expect(topics.enabled).toBe(true);
});

it("skips the automatic offer without a key or trust and suspends existing consent", async () => {
  await consent().ask(false);
  Object.assign(vscode.workspace, { isTrusted: false });
  await consent().ask(true);
  expect(consent(EXCERPT_LIMIT).enabled).toBe(false);
  expect(ask).not.toHaveBeenCalled();
});

it("asks again when the learner had agreed to a smaller excerpt", async () => {
  const topics = consent(true);
  expect(topics.enabled).toBe(false);
  ask.mockResolvedValue("Yes" as never);
  await topics.ask(true);
  expect(ask.mock.calls[0]![1]).toMatchObject({ detail: expect.stringContaining("3,000 characters") });
  expect(topics.enabled).toBe(true);
});
