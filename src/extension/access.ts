import type * as vscode from "vscode";
import { guarded, SarvamClient } from "../sarvam/client";
import type { ViewState } from "../shared/view";

/** Halo's own server (see server/), which adds a shared Sarvam key and limits how much each person uses. Empty turns free access off. */
const FREE_URL = "";
const SECRET = "halo.sarvamKey";
const AGREED = "freeAccess";

/** How Halo reaches Sarvam: with the learner's own key, or through Halo's server once they agree to it. */
export class Access {
  private key?: string;

  constructor(private readonly secrets: vscode.SecretStorage, private readonly state: vscode.Memento) {}

  async load(): Promise<void> {
    this.key = await this.secrets.get(SECRET);
  }

  isKey = (name: string) => name === SECRET;

  get ready(): boolean {
    return !!this.key || this.free === "on";
  }

  /** Undefined with a key of their own, which always comes first. */
  get free(): ViewState["freeAccess"] {
    if (this.key || !this.freeUrl) return undefined;
    return this.state.get(AGREED) ? "on" : "offered";
  }

  client(allowed?: () => boolean): SarvamClient | undefined {
    const fetch = allowed && guarded(allowed);
    // Environment variables, not settings: a cloned project must not be able to redirect the key or the code.
    if (this.key) return new SarvamClient({ apiKey: this.key, baseUrl: process.env.HALO_SARVAM_URL, fetch });
    return this.free === "on" ? new SarvamClient({ baseUrl: this.freeUrl, fetch }) : undefined;
  }

  async saveKey(key: string): Promise<void> {
    await this.secrets.store(SECRET, key);
    this.key = key;
  }

  removeKey = () => this.secrets.delete(SECRET);

  agreeToFree = () => this.state.update(AGREED, true);

  stopFree = () => this.state.update(AGREED, undefined);

  private get freeUrl(): string {
    return process.env.HALO_FREE_URL ?? FREE_URL;
  }
}
