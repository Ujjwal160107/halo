import * as vscode from "vscode";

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
