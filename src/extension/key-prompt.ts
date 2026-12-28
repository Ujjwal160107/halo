import * as vscode from "vscode";
import { EXCERPT_LIMIT } from "../shared/view";

const KEY_PAGE = "https://indus.sarvam.ai/key-management";

/** Asks for a Sarvam key. An input box cannot hold a link, so a button opens the page that makes keys. */
export function askForKey(): Promise<string | undefined> {
  const box = vscode.window.createInputBox();
  const getKey = { iconPath: new vscode.ThemeIcon("link-external"), tooltip: "Get a key in your browser" };
  box.title = "Sarvam API key";
  box.placeholder = "Paste your key here";
  box.prompt = "No key yet? The button above opens indus.sarvam.ai/key-management. Your key stays in your system's secure storage. With it, the code being discussed and your answers go to Sarvam.";
  box.password = true;
  box.ignoreFocusOut = true;
  box.buttons = [getKey];
  return new Promise((resolve) => {
    box.onDidTriggerButton(() => void vscode.env.openExternal(vscode.Uri.parse(KEY_PAGE)));
    box.onDidChangeValue(() => (box.validationMessage = undefined));
    box.onDidAccept(() => {
      const key = box.value.trim();
      if (!key) return void (box.validationMessage = "Paste your key here.");
      resolve(key);
      box.hide();
    });
    box.onDidHide(() => (resolve(undefined), box.dispose()));
    box.show();
  });
}

/** Everything free access sends, said before the first request. Keep in step with "Privacy" in the README. */
export const FREE_NOTICE =
  "Halo sends these through its own server to Sarvam AI, which writes and speaks the lessons:\n\n" +
  `• Up to ${EXCERPT_LIMIT.toLocaleString("en")} characters from recent messages in the Codex or Claude chat you have open\n` +
  "• The code being explained, your agent's closing message and the code it changed\n" +
  "• Your questions, answers and voice recordings\n\n" +
  "Likely secrets are removed first, but filtering can miss private text. Halo's server does not save any of this. It counts use per network address to keep a daily limit. Stop at any time with Halo: Stop Free Access.";

/** A saved false is a decision too. A saved yes is the number of characters it allowed, so a larger excerpt asks again. */
export class TopicConsent {
  private asking = false;

  constructor(private state: vscode.Memento) {}

  get enabled() {
    return this.state.get("dynamicTopics") === EXCERPT_LIMIT && vscode.workspace.isTrusted;
  }

  async ask(hasKey: boolean, explicit = false) {
    if (!vscode.workspace.isTrusted || this.asking ||
        (!explicit && (!hasKey || [false, EXCERPT_LIMIT].includes(this.state.get("dynamicTopics")!)))) return false;
    this.asking = true;
    try {
      const answer = await vscode.window.showInformationMessage("Use recent chat messages for Halo topics in this project?", {
        modal: true,
        detail: `While Halo is visible, Halo sends short, redacted pieces of the selected Codex or Claude chat to Sarvam to find topics and explain them. Up to ${EXCERPT_LIMIT.toLocaleString("en")} characters from recent messages go each time they change and when you ask for an explanation or follow-up. Your questions, prior replies and explanation may also go to Sarvam for answers, quizzes and speech. Filtering can miss private text. With free access this goes through Halo's server. With your own key it uses your API credits. Choose No for local keywords and general explanations. Change this later with Halo: Enable Dynamic Topics or Halo: Disable Dynamic Topics.`,
      }, "Yes", "No");
      const enable = answer === "Yes" && vscode.workspace.isTrusted;
      await this.state.update("dynamicTopics", enable && EXCERPT_LIMIT);
      return enable;
    } finally { this.asking = false; }
  }

  /** For a dialog that has already said what is sent. */
  async agree() {
    if (vscode.workspace.isTrusted) await this.state.update("dynamicTopics", EXCERPT_LIMIT);
  }

  disable() {
    return this.state.update("dynamicTopics", false);
  }
}
