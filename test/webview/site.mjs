/** Plays the recorded lesson on the "try it in your browser" page from start to end: `npm run test:site`. */
import { serveSite } from "../../scripts/site.mjs";
import { launch } from "./browser.mjs";

const failures = [];
let passed = 0;
const check = (what, ok) => (ok ? passed++ : failures.push(what));

const site = await serveSite();
const browser = await launch(site.url);
try {
  const page = await browser.newPage();
  const go = async (path) => {
    await page.run((url) => void (location.href = url), site.url + path);
    check(`${path || "the page"} loads`, await page.until((end) => location.pathname === `/${end}` && document.readyState === "complete", path));
  };
  const click = (name) => page.run((focus) => document.querySelector(`[data-focus="${focus}"]`).click(), name);
  const speaking = () => page.until(() => !document.querySelector(".speaking").hidden);
  const text = (selector) => page.run((css) => document.querySelector(css)?.textContent ?? "", selector);
  const field = () => page.run(() => document.querySelector("#topic-question").value);

  await go("");
  check("the sidebar shows in the page", await page.until(() => !!document.querySelector("iframe").contentDocument.querySelector(".topic")));
  check("nothing is wider than the page", await page.run(() => document.documentElement.scrollWidth <= innerWidth));

  await go("sidebar.html");
  await page.until(() => !!document.querySelector(".topic"));
  await click("chat-topic-0");
  check("the steps show first", await page.until(() => !!document.querySelector(".topic-stage")?.textContent));
  check("the lesson arrives", await page.until(() => document.querySelector(".topic-result .topic-answer")?.textContent.startsWith("Debouncing ka matlab")));
  check("the lesson is spoken", await speaking());
  check("the recorded question is ready to send", (await field()) === "Agar main dheere type karun toh?");

  await click("chat-send");
  check("the reply arrives", await page.until(() => !!document.querySelector(".topic-study .topic-answer")));
  check("the reply is spoken", await speaking());
  await page.run(() => {
    const input = document.querySelector("#topic-question");
    input.value = "Something else?";
    input.form.requestSubmit();
  });
  check("another question is declined honestly", await page.until(() => document.querySelector(".topic-study").textContent.includes("recorded lesson")));

  await click("chat-quiz");
  await page.until(() => !!document.querySelector('[data-focus="chat-option-1"]'));
  await click("chat-option-1");
  check("the quiz says it was right", await page.until(() => document.querySelector(".topic-study").textContent.includes("Bilkul sahi")));

  for (const [language, start] of [["english", "Debouncing means"], ["hindi", "Debouncing का मतलब"]]) {
    await page.run((value) => {
      const select = document.querySelector('[data-focus="language"]');
      select.value = value;
      select.dispatchEvent(new Event("change"));
    }, language);
    check(`${language} shows its own text`, (await text(".topic-result .topic-answer")).startsWith(start));
    check(`changing to ${language} stops the voice`, await page.run(() => document.querySelector(".speaking").hidden));
    await click("chat-hear-0");
    check(`the ${language} lesson is spoken`, await speaking());
    await click("chat-hear-1");
    check(`the ${language} reply is spoken`, await speaking());
  }
  for (const error of page.errors) failures.push(`Error in the page: ${error}`);
} finally {
  await browser.close();
  await site.stop();
}

for (const failure of failures) console.error(`FAIL ${failure}`);
console.log(`${passed} page checks passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
