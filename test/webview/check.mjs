/**
 * Checks the sidebar in a real browser with synthetic data: `npm run test:webview`.
 * Add words to run only the checks whose name contains one of them: `npm run test:webview -- "short panel" focus`.
 */
import { startPreview } from "../../scripts/preview.mjs";
import { launch, sleep } from "./browser.mjs";
import { FLOWS } from "./flows.mjs";
import { findLayoutProblems, findShortPanelProblems } from "./layout.mjs";

const TABS = 4;
const only = process.argv.slice(2);
const failures = [];
let passed = 0;
const check = (group) => (what, ok) => {
  if (ok) passed++;
  else failures.push(`${group}: ${what}`);
};

/** VS Code only starts a sound within seconds of a click, unless the player was loaded during one. */
async function checkLateVoice(url) {
  const strict = await launch(url, { sound: "user-gesture-required" });
  try {
    const page = await strict.newPage();
    await page.open();
    const speaks = async () => {
      await page.run(() => window.dispatchEvent(new MessageEvent("message", { data: { type: "play", audio: preview.tone(1) } })));
      await page.until(() => !document.querySelector(".speaking").hidden || !document.querySelector("p.notice[role=alert]").hidden);
      return page.run(() => !document.querySelector(".speaking").hidden);
    };
    check("late voice")("the browser blocks sound before any click", !(await speaks()));
    await page.run(() => document.querySelector(".topic").focus());
    await page.press("Enter");
    // The browser forgets a click after five seconds.
    await sleep(5500);
    check("late voice")("a voice that comes long after the click still plays", await speaks());
  } finally {
    await strict.close();
  }
}

const preview = await startPreview();
const browser = await launch(preview.url);
try {
  const pages = await Promise.all(Array.from({ length: TABS }, () => browser.newPage()));
  await pages[0].open();
  const scenarios = await pages[0].run(() => Object.keys(preview.scenarios));
  const lessons = await pages[0].run(() => preview.lessons);
  const languages = ["english", "hinglish", "hindi"];

  const jobs = [];
  /** A check that breaks counts as a failure and does not stop the rest. */
  const add = (name, job) => {
    if (only.length && !only.some((words) => name.includes(words))) return;
    jobs.push((page) => job(page, check(name)).catch((error) => failures.push(`${name}: ${error.message.split("\n")[0]}`)));
  };
  for (const [name, flow] of Object.entries(FLOWS)) add(name, flow);
  const inspect = (view) =>
    add(["layout", ...Object.values(view)].join(" / "), async (page, check) => {
      await page.open(view);
      const problems = await page.run(findLayoutProblems);
      check(problems.join("; "), problems.length === 0);
    });
  for (const theme of ["vscode-dark", "vscode-light", "vscode-high-contrast"])
    for (const width of [240, 320, 460]) for (const language of languages) for (const scenario of scenarios) inspect({ theme, width, language, scenario });
  // Colours do not depend on the width or the language, nor wrapping on the theme.
  for (const scenario of [...scenarios, ...lessons]) inspect({ theme: "vscode-high-contrast-light", width: 320, language: "english", scenario });
  for (const language of languages) {
    for (const scenario of [...scenarios, ...lessons]) inspect({ theme: "vscode-dark", width: 260, language, scenario });
    for (const scenario of lessons) inspect({ theme: "vscode-light", width: 320, language, scenario });
    for (const width of [240, 260, 320])
      for (const height of [400, 500])
        for (const scenario of ["lesson", "lesson, key rejected"])
          add(["short panel", width, height, language, scenario].join(" / "), async (page, check) => {
            await page.open({ scenario, width, height, language });
            await page.run(() => {
              preview.show({ chat: preview.scenarios["long answer"].chat });
              const toggle = document.querySelector(".topics-toggle");
              if (toggle.getAttribute("aria-expanded") === "false") toggle.click();
            });
            const problems = await page.run(findShortPanelProblems);
            check(problems.join("; "), problems.length === 0);
          });
  }

  const queue = jobs.values();
  await Promise.all([
    ...(only.length && !only.includes("late voice") ? [] : [checkLateVoice(preview.url)]),
    ...pages.map(async (page) => {
      for (const job of queue) await job(page);
    }),
  ]);
  for (const page of pages) for (const error of page.errors) failures.push(`Error in the page: ${error}`);
} finally {
  await browser.close();
  await preview.stop();
}

for (const failure of failures) console.error(`FAIL ${failure}`);
console.log(`${passed} browser checks passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
