/** Builds the "try it in your browser" page into dist/site. `--serve` also opens it locally. Not part of the extension. */
import { copyFile, cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, context } from "esbuild";

const outdir = "dist/site";
const options = {
  entryPoints: { sidebar: "site/sidebar.ts", page: "site/page.css" },
  outdir,
  bundle: true,
  minify: true,
  platform: "browser",
  target: ["chrome120", "safari17", "firefox128"],
  loader: { ".woff2": "file" },
};

export async function buildSite() {
  await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });
  for (const page of ["index.html", "sidebar.html"]) await copyFile(`site/${page}`, `${outdir}/${page}`);
  await copyFile("media/mascot.png", `${outdir}/mascot.png`);
  await copyFile("media/fonts/OFL.txt", `${outdir}/OFL.txt`);
  await cp("site/voice", `${outdir}/voice`, { recursive: true });
  await build(options);
}

/** Port 0 picks a free one. */
export async function serveSite(port = 0) {
  await buildSite();
  const site = await context(options);
  const served = await site.serve({ servedir: outdir, host: "127.0.0.1", port });
  return { url: `http://127.0.0.1:${served.port}/`, stop: () => site.dispose() };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--serve")) console.log(`Halo page: ${(await serveSite(Number(process.env.PORT ?? 0))).url}`);
  else await buildSite();
}
