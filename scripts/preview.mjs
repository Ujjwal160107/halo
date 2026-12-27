/** Shows the sidebar in a browser with synthetic chats: `node scripts/preview.mjs`. Not part of the extension. */
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { context } from "esbuild";

const outdir = "dist/preview";
/** Builds the preview and serves it. Port 0 picks a free one. */
export async function startPreview(port = 0) {
  await mkdir(outdir, { recursive: true });
  await copyFile("media/mascot.png", `${outdir}/mascot.png`);
  await writeFile(`${outdir}/index.html`, PAGE);
  const preview = await context({
    entryPoints: { preview: "test/webview/preview.ts" },
    outdir,
    bundle: true,
    platform: "browser",
    target: "chrome120",
    loader: { ".woff2": "file" },
    sourcemap: true,
  });
  const served = await preview.serve({ servedir: outdir, host: "127.0.0.1", port });
  return { url: `http://127.0.0.1:${served.port}/`, stop: () => preview.dispose() };
}

const PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Halo sidebar preview</title>
<link rel="stylesheet" href="preview.css">
<style>
  /* VS Code supplies these in high contrast. */
  body.vscode-high-contrast { --vscode-editor-background: #000; --vscode-foreground: #fff; --vscode-contrastBorder: #6fc3df; --vscode-textLink-foreground: #21a6ff; }
  body.vscode-high-contrast-light { --vscode-editor-background: #fff; --vscode-foreground: #292929; --vscode-contrastBorder: #0f4a85; --vscode-textLink-foreground: #0f4a85; }
  body { display: flex; flex-direction: column; }
  #controls { display: flex; flex: none; flex-wrap: wrap; font: 13px system-ui; border-bottom: 1px dashed; }
  #app { flex: 1; min-height: 0; border-right: 1px dashed var(--line); }
  .bare #controls { display: none; }
</style>
<div id="controls"></div>
<div id="app" data-mascot="mascot.png"></div>
<script src="preview.js"></script>
`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`Halo sidebar preview: ${(await startPreview(Number(process.env.PORT ?? 0))).url}`);
}
