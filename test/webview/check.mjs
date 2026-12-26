/** Checks the sidebar in a real browser with synthetic data: `npm run test:webview`. */
import { startPreview } from "../../scripts/preview.mjs";
import { launch } from "./browser.mjs";
import { FLOWS } from "./flows.mjs";
import { findLayoutProblems } from "./layout.mjs";

const TABS = 4;
const failures = [];
let passed = 0;
const check = (group) => (what, ok) => {
  if (ok) passed++;
  else failures.push(`${group}: ${what}`);
};

const preview = await startPreview();
const browser = await launch(preview.url);
try {
  const pages = await Promise.all(Array.from({ length: TABS }, () => browser.newPage()));
  await pages[0].open();
  const scenarios = await pages[0].run(() => Object.keys(preview.scenarios));

  const jobs = Object.entries(FLOWS).map(([name, flow]) => (page) => flow(page, check(name)));
  for (const theme of ["vscode-dark", "vscode-light", "vscode-high-contrast"])
    for (const width of [240, 320, 460])
      for (const language of ["english", "hinglish", "hindi"])
        for (const scenario of scenarios)
          jobs.push(async (page) => {
            await page.open({ theme, width, language, scenario });
            const problems = await page.run(findLayoutProblems);
            check([theme, width, language, scenario].join(" / "))(problems.join("; "), problems.length === 0);
          });

  const queue = jobs.values();
  await Promise.all(
    pages.map(async (page) => {
      for (const job of queue) await job(page);
    }),
  );
  for (const page of pages) for (const error of page.errors) failures.push(`Error in the page: ${error}`);
} finally {
  await browser.close();
  await preview.stop();
}

for (const failure of failures) console.error(`FAIL ${failure}`);
console.log(`${passed} browser checks passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
