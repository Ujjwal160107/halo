/** What a learner does, mostly by keyboard. Each flow gets a fresh page and a `check(what, passed)`. */
import { sleep } from "./browser.mjs";

const focus = (page, selector) => page.run((s) => document.querySelector(s).focus(), selector);
const click = (page, selector) => page.run((s) => document.querySelector(s).click(), selector);
const focused = (page) => page.run(() => document.activeElement?.dataset.focus);
const lastSent = (page) => page.run(() => preview.log.at(-1));
const sentCount = (page) => page.run(() => preview.log.length);
const shows = (page, selector, text) => page.until((s, t) => document.querySelector(s)?.textContent.includes(t), selector, text);

export const FLOWS = {
  async "explains a topic and keeps keyboard focus"(page, check) {
    await page.open();
    await focus(page, "[data-focus=chat-topic-0]");
    await page.press("Enter");
    const { type, id, topic } = await lastSent(page);
    check("asks for Redis in the selected chat", type === "explainTopic" && id === "codex/demo" && topic === "Redis");
    check("focus stays while waiting", (await focused(page)) === "chat-topic-0");
    const sent = await sentCount(page);
    await page.press("Enter");
    check("a second press is ignored while waiting", (await sentCount(page)) === sent);
    check("the answer appears", await shows(page, ".topic-answer", "Redis can keep"));
    check("focus stays after the answer", (await focused(page)) === "chat-topic-0");
  },

  async "switches chat and refreshes"(page, check) {
    await page.open({ scenario: "answer" });
    await page.run(() => {
      const select = document.querySelector(".chat-switcher select");
      select.focus();
      select.value = "claude/other";
      select.dispatchEvent(new Event("change"));
    });
    check("labels change", await shows(page, ".topic-choices", "OAuth"));
    check("the old answer goes", await page.run(() => !document.querySelector(".topic-answer")));
    check("it says the learner chose this chat", await shows(page, ".chat-source", "You picked"));
    check("focus stays on the switcher", (await focused(page)) === "chat-switcher");
    await page.press("Tab");
    check("Tab goes to the first topic", (await focused(page)) === "chat-topic-0");
    await page.press("Tab", { shift: true });
    await page.press("Tab", { shift: true });
    check("Shift+Tab goes back to Refresh", (await focused(page)) === "chat-refresh");
    check("focus is visible", await page.run(() => getComputedStyle(document.activeElement).outlineStyle === "solid"));
    await page.press(" ");
    check("Space refreshes", (await lastSent(page)).type === "refreshChats" && (await shows(page, ".topics h1", "Looking")));
    check("automatic selection returns", await shows(page, ".chat-source", "Most recent"));
    check("focus stays on Refresh", (await focused(page)) === "chat-refresh");
  },

  async "asks for a key before explaining"(page, check) {
    await page.open({ scenario: "no key" });
    await click(page, ".topic");
    check("a topic asks for the key", (await lastSent(page)).type === "addKey");
    await page.open({ scenario: "error: key" });
    await click(page, "[data-focus=chat-key]");
    check("a refused key can be replaced", (await lastSent(page)).type === "addKey");
  },

  async "retries after a failure"(page, check) {
    await page.open({ scenario: "error: offline" });
    await focus(page, "[data-focus=chat-retry]");
    await page.press("Enter");
    check("asks again", (await lastSent(page)).type === "explainTopic");
    check("focus moves to the topic, not away", (await focused(page)) === "chat-topic-0");
  },

  async "leaves an open lesson alone"(page, check) {
    await page.open({ scenario: "lesson", height: 520 });
    check("topics start folded", await page.run(() => document.querySelector(".topics-body").hidden));
    const scrolled = await page.run(() => {
      document.querySelector(".dock input").value = "half an ans";
      const lesson = document.querySelector("#app > main");
      lesson.scrollTop = 60;
      return lesson.scrollTop;
    });
    await focus(page, ".topics-toggle");
    await page.press("Enter");
    check("Enter unfolds them", await page.run(() => !document.querySelector(".topics-body").hidden));
    await focus(page, "[data-focus=chat-topic-1]");
    await page.press("Enter");
    check("the answer appears", await shows(page, ".topic-answer", "Redis"));
    await click(page, "[data-focus=chat-refresh]");
    check("refresh finishes", await shows(page, ".chat-source", "Most recent"));
    check("the half-typed answer is kept", await page.run(() => document.querySelector(".dock input").value === "half an ans"));
    check("nothing was submitted", await page.run(() => !preview.log.some((message) => message.type === "answer")));
    check("the lesson did not scroll", (await page.run(() => document.querySelector("#app > main").scrollTop)) === scrolled);
    await focus(page, ".dock input");
    await page.run(() => preview.show());
    await sleep(50);
    check("a redraw does not interrupt typing", await page.run(() => document.activeElement.matches(".dock input")));
  },
};
