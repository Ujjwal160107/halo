import * as vscode from "vscode";
import type { Finding, Lesson } from "../core/concept";

const band = (light: string, dark: string) => ({ light: { backgroundColor: light }, dark: { backgroundColor: dark } });
const BUTTER = { light: "#7d5600", dark: "#f6d277" };

/** Marks the lines a lesson is about. The notes give the answer away, so they come later. */
export class Highlights implements vscode.Disposable {
  private readonly block = vscode.window.createTextEditorDecorationType({ isWholeLine: true, ...band("#f6d27722", "#f6d2770d") });
  private readonly line = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    ...band("#f6d27755", "#f6d2772b"),
    overviewRulerColor: BUTTER.dark,
    overviewRulerLane: vscode.OverviewRulerLane.Center,
  });
  private readonly focus = vscode.window.createTextEditorDecorationType({
    light: { textDecoration: `underline 2px ${BUTTER.light}; text-underline-offset: 5px` },
    dark: { textDecoration: `underline 2px ${BUTTER.dark}; text-underline-offset: 5px` },
  });
  private readonly note = vscode.window.createTextEditorDecorationType({ rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed });

  private uri?: string;
  private finding?: Finding;
  private notes: Lesson["notes"] = [];

  show(uri: vscode.Uri | undefined, finding: Finding | undefined, notes: Lesson["notes"]): void {
    this.uri = uri?.toString();
    this.finding = finding;
    this.notes = notes;
    this.refresh();
  }

  refresh(): void {
    for (const editor of vscode.window.visibleTextEditors) this.paint(editor);
  }

  private paint(editor: vscode.TextEditor): void {
    const { finding, notes } = this;
    if (!finding || editor.document.uri.toString() !== this.uri) {
      for (const type of [this.block, this.line, this.focus, this.note]) editor.setDecorations(type, []);
      return;
    }
    const { focus, block } = finding;
    editor.setDecorations(this.block, [new vscode.Range(block.line - 1, 0, block.endLine - 1, 0)]);
    editor.setDecorations(this.line, [new vscode.Range(focus.line - 1, 0, focus.line - 1, 0)]);
    editor.setDecorations(this.focus, [new vscode.Range(focus.line - 1, focus.column, focus.endLine - 1, focus.endColumn)]);
    editor.setDecorations(
      this.note,
      notes
        .filter((n) => n.line <= editor.document.lineCount)
        .map((n) => {
          const { end } = editor.document.lineAt(n.line - 1).range;
          const after = (color: string | vscode.ThemeColor) => ({ after: { contentText: n.text, margin: "0 0 0 3em", color } });
          const quiet = new vscode.ThemeColor("descriptionForeground");
          return {
            range: new vscode.Range(end, end),
            renderOptions: { light: after(n.strong ? BUTTER.light : quiet), dark: after(n.strong ? BUTTER.dark : quiet) },
          };
        }),
    );
  }

  dispose(): void {
    for (const type of [this.block, this.line, this.focus, this.note]) type.dispose();
  }
}
