import { afterEach, beforeEach, expect, it } from "vitest";
import type * as vscode from "vscode";
import { Access } from "../src/extension/access";

beforeEach(() => void (process.env.HALO_FREE_URL = "https://halo.test"));
afterEach(() => void delete process.env.HALO_FREE_URL);

function setup() {
  let key: string | undefined;
  const secrets = {
    get: async () => key,
    store: async (_name: string, value: string) => void (key = value),
    delete: async () => void (key = undefined),
  } as unknown as vscode.SecretStorage;
  const memory = new Map<string, unknown>();
  const state = { get: (name: string) => memory.get(name), update: async (name: string, value: unknown) => void memory.set(name, value) } as unknown as vscode.Memento;
  return new Access(secrets, state);
}

it("sends nothing until the learner agrees, and stops when they say so", async () => {
  const access = setup();
  expect([access.free, access.ready, access.client()]).toEqual(["offered", false, undefined]);
  await access.agreeToFree();
  expect([access.free, access.ready, !!access.client()]).toEqual(["on", true, true]);
  await access.stopFree();
  expect([access.free, access.ready, access.client()]).toEqual(["offered", false, undefined]);
});

it("uses their own key first", async () => {
  const access = setup();
  await access.agreeToFree();
  await access.saveKey("own");
  expect([access.free, access.ready]).toEqual([undefined, true]);
  await access.removeKey();
  // The extension does this when VS Code reports the change.
  await access.load();
  expect(access.free).toBe("on");
});

it("has nothing to offer without a server", () => {
  process.env.HALO_FREE_URL = "";
  expect(setup().free).toBeUndefined();
});
