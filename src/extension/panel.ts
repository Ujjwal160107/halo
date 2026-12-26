import { randomBytes } from "node:crypto";
import * as vscode from "vscode";
import type { FromView, ToView, ViewState } from "../shared/view";

/** Lessons the learner has not answered yet, for the badge and the status bar. */
export function unread({ waiting, lesson }: ViewState): { count: number; label: string } {
  const count = waiting + (lesson && !lesson.answered ? 1 : 0);
  return { count, label: `${count} ${count === 1 ? "lesson" : "lessons"}` };
}

export class Panel implements vscode.WebviewViewProvider {
  static readonly id = "halo.panel";
  private view?: vscode.WebviewView;
  private last?: ViewState;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly onMessage: (message: FromView) => void,
    private readonly onOpen: () => void,
  ) {}

  get visible(): boolean {
    return !!this.view?.visible;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.onDidChangeVisibility(() => { this.onOpen(); });
    if (view.visible) this.onOpen();
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "dist"), vscode.Uri.joinPath(this.extensionUri, "media")],
    };
    view.webview.onDidReceiveMessage((message: FromView) => {
      if (message.type === "ready") this.last && this.send({ type: "state", state: this.last });
      else this.onMessage(message);
    });
    view.onDidDispose(() => { this.view = undefined; this.onOpen(); });
    view.webview.html = this.html(view.webview);
    this.badge();
  }

  render(state: ViewState): void {
    this.last = state;
    this.send({ type: "state", state });
    this.badge();
  }

  send(message: ToView): void {
    void this.view?.webview.postMessage(message);
  }

  private badge(): void {
    if (!this.view || !this.last) return;
    const { count, label } = unread(this.last);
    this.view.badge = count > 0 ? { value: count, tooltip: label } : undefined;
  }

  private html(webview: vscode.Webview): string {
    const file = (...path: string[]) => webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, ...path));
    const nonce = randomBytes(16).toString("base64");
    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource}`,
      `font-src ${webview.cspSource}`,
      // Tick and waveform sizes are set through element styles.
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
      "media-src data:",
    ].join("; ");
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="${file("dist", "webview.css")}">
</head>
<body>
<div id="app" data-mascot="${file("media", "mascot.png")}"></div>
<script nonce="${nonce}" src="${file("dist", "webview.js")}"></script>
</body>
</html>`;
  }
}
