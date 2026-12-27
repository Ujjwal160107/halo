import { beforeEach, expect, it, vi } from "vitest";
import * as vscode from "vscode";
import { TopicConsent } from "../src/extension/key-prompt";

vi.mock("vscode", () => ({ workspace: { isTrusted: true }, window: { showInformationMessage: vi.fn() } }));
const ask = vi.mocked(vscode.window.showInformationMessage);
beforeEach(() => {
  ask.mockReset();
  Object.assign(vscode.workspace, { isTrusted: true });
});

function consent(previous?: boolean) {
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

it.each([true, false])("honours an existing command decision of %s", async previous => {
  const topics = consent(previous);
  await topics.ask(true);
  expect(topics.enabled).toBe(previous);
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
  expect(consent(true).enabled).toBe(false);
  expect(ask).not.toHaveBeenCalled();
});
