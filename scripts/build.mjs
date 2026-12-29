import { build } from "esbuild";

const production = process.argv.includes("--production");
const common = { bundle: true, minify: production, sourcemap: !production, logLevel: "warning" };
const node = { ...common, platform: "node", format: "cjs", target: "node20", external: ["vscode"] };

await Promise.all([
  build({ ...node, entryPoints: ["src/extension/simulator-child.ts"], outfile: "dist/simulator-child.js" }),
  build({ ...node, entryPoints: ["src/extension/extension.ts"], outfile: "dist/extension.js" }),
  build({
    ...common,
    entryPoints: { webview: "src/webview/main.ts" },
    outdir: "dist",
    platform: "browser",
    target: "chrome120",
    loader: { ".woff2": "file" },
  }),
  ...(production
    ? []
    : [
        build({ ...node, entryPoints: ["test/vscode/suite.ts"], outfile: "dist/test/suite.js" }),
        build({ ...node, entryPoints: ["scripts/smoke.ts", "scripts/evaluate.ts", "scripts/live-check.ts", "scripts/topic-check.ts"], outdir: "dist" }),
      ]),
]);
