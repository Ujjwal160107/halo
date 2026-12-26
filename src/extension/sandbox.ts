import * as vscode from "vscode";
import type { Finding } from "../core/concept";
import { checkFix } from "../core/registry";

const HEADER = "// @ts-nocheck\n// Halo sandbox: a safe copy. Your project will not change. Save to check your fix.\n\n";

/** Practice copies live in the extension's own folder, never in the project. */
export class Sandbox {
  private readonly open = new Map<string, string>();

  constructor(private readonly root: vscode.Uri) {}

  async start(finding: Finding, original: vscode.Uri): Promise<void> {
    const name = original.path.split("/").at(-1)!;
    // One folder per lesson, so two files called index.ts do not collide.
    const uri = vscode.Uri.joinPath(this.root, hash(finding.id), name);
    // Keep unfinished practice; start over when the last attempt already solved it.
    const attempt = await read(uri);
    if (attempt === undefined || (!this.open.has(uri.toString()) && checkFix(attempt, finding) === "fixed")) {
      const source = await read(original);
      if (source === undefined) throw new Error("The original file is no longer there.");
      await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(HEADER + source));
    }
    this.open.set(uri.toString(), finding.id);
    const editor = await vscode.window.showTextDocument(uri, { viewColumn: vscode.ViewColumn.Active, preview: false });
    const line = Math.min(finding.focus.line + HEADER.split("\n").length - 2, editor.document.lineCount - 1);
    editor.selection = new vscode.Selection(line, 0, line, 0);
    editor.revealRange(new vscode.Range(line, 0, line, 0), vscode.TextEditorRevealType.InCenter);
  }

  /** The lesson a saved document belongs to, if it is a sandbox copy. */
  findingFor(uri: vscode.Uri): string | undefined {
    return this.open.get(uri.toString());
  }

  contains(uri: vscode.Uri): boolean {
    return uri.path.startsWith(this.root.path + "/");
  }
}

function hash(text: string): string {
  let h = 5381;
  for (const char of text) h = ((h * 33) ^ char.codePointAt(0)!) >>> 0;
  return h.toString(36);
}

async function read(uri: vscode.Uri): Promise<string | undefined> {
  try {
    return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
  } catch {
    return undefined;
  }
}
