/** What a learner does, mostly by keyboard. Each flow gets a fresh page and a `check(what, passed)`. */
import { sleep } from "./browser.mjs";

const focus = (page, selector) => page.run((s) => document.querySelector(s).focus(), selector);
const click = (page, selector) => page.run((s) => document.querySelector(s).click(), selector);
const focused = (page) => page.run(() => document.activeElement?.dataset.focus);
const lastSent = (page) => page.run(() => preview.log.at(-1));
const sentCount = (page) => page.run(() => preview.log.length);
const activity = (page, value) => page.until((v) => document.querySelector(".dock").dataset.activity === v, value);
const speaking = (page, on) => page.until((v) => document.querySelector(".speaking").hidden !== v, on);
const onMic = (page) => page.run(() => document.activeElement.matches(".mic"));
const shows = (page, selector, text) => page.until((s, t) => document.querySelector(s)?.textContent.includes(t), selector, text);

export const FLOWS = {
  async "compares both checkout schedules"(page, check) {
    await page.open({ scenario: "last item" });
    check("both read first", await shows(page, ".race li:nth-child(2)", "B reads stock 1"));
    check("two orders", await shows(page, ".race strong", "2 orders confirmed. Stock left 0."));
    await focus(page, "[data-focus=race-atomic]");
    await page.press("Enter");
    check("only one order", await shows(page, ".race strong", "1 order confirmed. Stock left 0."));
    check("B sees the decrement", await shows(page, ".race li:last-child", "B reads stock 0"));
    await page.run(() => preview.show({ language: "hinglish" }));
    check("mode survives language change", await shows(page, ".race li:last-child", "B stock 0 padha"));
    check("focus stays on the mode", await focused(page) === "race-atomic");
    await click(page, "[data-focus=race-unsafe]");
    check("switches back", await shows(page, ".race strong", "2 order confirm hue"));
  },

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

  async "keeps its place when the language changes"(page, check) {
    await page.open({ scenario: "long answer", height: 420 });
    const place = await page.run(() => (document.querySelector(".topics").scrollTop = 0));
    await page.run(() => preview.show({ language: "hinglish" }));
    check("the words change", await shows(page, ".topic-result", "AI"));
    check("the panel does not jump", (await page.run(() => document.querySelector(".topics").scrollTop)) === place);
  },

  async "switches to Hindi from the menu"(page, check) {
    await page.open({ scenario: "lesson answered", width: 240 });
    await page.run(() => {
      const menu = document.querySelector("[data-focus=language]");
      menu.focus();
      menu.value = "hindi";
      menu.dispatchEvent(new Event("change"));
    });
    const { type, language } = await lastSent(page);
    check("the host is told", type === "language" && language === "hindi");
    check("the menu names it in Hindi", await page.run(() => document.querySelector("[data-focus=language]").selectedOptions[0].textContent === "हिंदी"));
    check("the words change", await shows(page, "[data-focus=sandbox]", "Sandbox में fix try करो"));
    check("the picture changes", await shows(page, ".db-wait", "हर query 10 ms। 1,010 ms"));
    check("the page is marked as Hindi", await page.run(() => document.documentElement.lang === "hi"));
    check("focus stays on the menu", (await focused(page)) === "language");
    check("Devanagari uses the bundled font", await page.until(() =>
      [...document.fonts].some((font) => font.family.includes("Anek") && font.unicodeRange.includes("U+900") && font.status === "loaded")));
  },

  async "waits for a question that is being written"(page, check) {
    await page.open({ scenario: "lesson preparing" });
    check("it says what Halo is doing", await shows(page, "main h1", "Looking at the code"));
    check("there is nothing to answer, hear or give up on", await page.run(() =>
      document.querySelector(".dock").hidden && !document.querySelector("[data-focus=reveal], [data-focus=hear]")));
    check("it can be skipped", await page.run(() => !!document.querySelector("[data-focus=next]")));
    await page.run(() => preview.show({ lesson: preview.scenarios.lesson.lesson }));
    check("the question arrives", await shows(page, "main h1", "How many queries"));
    check("the learner can answer", await page.run(() => !document.querySelector(".dock").hidden));
  },

  async "says which words a model wrote"(page, check) {
    const labels = () => page.run(() => [...document.querySelectorAll("main .label")].filter((label) => /AI/.test(label.textContent)).map((label) => label.textContent));
    await page.open({ scenario: "lesson live" });
    check("the question and the hint are labelled", (await labels()).join("|") === "Written by AI. It can be wrong.|Written by AI. It can be wrong.");
    await page.run(() => preview.show({ language: "hinglish" }));
    check("in Hinglish too", await shows(page, ".challenge", "AI ne likha. Galti ho sakti hai."));
    await page.run(() => preview.show({ language: "hindi" }));
    check("in Hindi too", await shows(page, ".challenge", "AI ने लिखा। गलती हो सकती है।"));
    await page.open({ scenario: "lesson answered" });
    check("built-in words are not", (await labels()).length === 0);
  },

  async "folds for a new lesson before the chats have loaded"(page, check) {
    await page.open({ scenario: "lesson" });
    await click(page, ".topics-toggle");
    await page.run(() => {
      const { lesson, chat } = preview.scenarios.lesson;
      for (const change of [{ lesson: undefined, chat: undefined }, { lesson }, { chat }]) preview.show(change);
    });
    check("topics are folded", await page.run(() => document.querySelector(".topics-body").hidden));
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

  async "shows what a fix changed"(page, check) {
    await page.open({ scenario: "lesson answered" });
    check("no comparison before the fix", await page.run(() => !document.querySelector(".was") && document.querySelector(".total b").textContent === "101"));
    check("serial delay before batching", await shows(page, ".db-wait", "1,010 ms"));
    check("the concept is understood", await shows(page, ".steps [aria-current]", "understood"));
    await page.run(() => preview.show({ waiting: 0 }));
    check("leaving before the fix is called skipping", await shows(page, "[data-focus=next]", "Skip the fix"));
    await page.run(() => preview.show({ waiting: 2 }));
    await focus(page, "[data-focus=sandbox]");
    await page.press("Enter");
    check("the old total stays beside the new one", await shows(page, ".was", "was 101"));
    check("batching reduces estimated wait", await shows(page, ".db-wait", "1,010 ms → 20 ms"));
    await click(page, "[data-focus=size-10]");
    check("ten orders use eleven original queries", await shows(page, ".db-wait", "110 ms → 20 ms"));
    check("the new total is 2", await page.run(() => document.querySelector(".total b").textContent === "2"));
    check("the concept is practised", await shows(page, ".steps [aria-current]", "practised"));
    check("it says how many lessons wait", await shows(page, ".challenge", "2 more lessons waiting"));
    await click(page, "[data-focus=size-1000]");
    check("the batched estimate stays flat", await shows(page, ".db-wait", "10,010 ms → 20 ms"));
    check("both totals scale", await page.run(() => document.querySelector(".was").textContent === "was 1,001" && document.querySelector(".total b").textContent === "2"));
    await page.run(() => preview.show({ waiting: 0 }));
    check("the last lesson says Finish", await shows(page, "[data-focus=next]", "Finish lesson"));
    await page.open({ scenario: "lesson fixed" });
    check("a reloaded panel still has the old total", await shows(page, ".was", "was 101"));
    check("a reloaded panel still has the progress", await shows(page, ".steps [aria-current]", "practised"));
  },

  async "answers by voice"(page, check) {
    await page.open({ scenario: "lesson" });
    await focus(page, ".mic");
    await page.press("Enter");
    check("starts listening", await activity(page, "listening"));
    check("the clock runs towards the limit", await shows(page, ".time", "0:01 / 0:28"));
    check("credits Sarvam", await page.run(() => !!document.querySelector(".voice .credit").offsetParent));
    await page.press("Enter");
    check("stops listening", await activity(page, "transcribing"));
    const sent = await sentCount(page);
    await page.press("Enter");
    check("the mic is locked while busy", (await sentCount(page)) === sent);
    check("focus stays on the mic", await onMic(page));
    check("Halo speaks", await speaking(page, true));
    check("the text field stays usable", await page.run(() => !!document.querySelector(".dock input").offsetParent));
    check(
      "the reply stays in view",
      await page.run(() => document.querySelector(".turn:last-child").getBoundingClientRect().bottom <= document.querySelector("#app > main").getBoundingClientRect().bottom + 1),
    );
    await focus(page, ".speaking button");
    await page.press("Enter");
    check("Halo can be stopped", await speaking(page, false));
    check("focus moves to the mic", await onMic(page));
  },

  async "stops Halo's voice"(page, check) {
    await page.open({ scenario: "lesson" });
    await click(page, "[data-focus=hear]");
    check("the question is spoken", await speaking(page, true));
    await focus(page, ".speaking button");
    check("the row goes when the audio ends", await speaking(page, false));
    check("focus moves to the mic when it ends", await onMic(page));
    await click(page, "[data-focus=hear]");
    check("it can be heard again", await speaking(page, true));
    await click(page, ".mic");
    check("the mic stops playback", (await speaking(page, false)) && (await activity(page, "listening")));
  },

  async "does not scroll away while Halo speaks"(page, check) {
    await page.open({ scenario: "lesson answered", height: 520 });
    const scrollTop = () => page.run(() => document.querySelector("#app > main").scrollTop);
    const start = await page.run(() => {
      const lesson = document.querySelector("#app > main");
      lesson.scrollTop = lesson.scrollHeight;
      return lesson.scrollTop;
    });
    check("the last reply is scrolled past", await page.run(() => document.querySelector(".turn:last-child").getBoundingClientRect().bottom < document.querySelector("#app > main").getBoundingClientRect().top));
    await click(page, "[data-focus=hear]");
    await speaking(page, true);
    check("the lesson stays put when Halo starts", (await scrollTop()) === start);
    await speaking(page, false);
    check("the lesson stays put when Halo ends", (await scrollTop()) === start);
  },

  async "keeps the place after a typed answer"(page, check) {
    const answer = async () => {
      await page.open({ scenario: "lesson" });
      await page.run(() => {
        const input = document.querySelector(".dock input");
        input.focus();
        input.value = "101";
      });
      await page.press("Enter");
    };
    await answer();
    check("the answer is sent", await page.run(() => preview.log.some((message) => message.type === "answer" && message.text === "101")));
    await activity(page, "idle");
    check("typing carries on", await page.until(() => document.activeElement.matches(".dock input")));
    await answer();
    await focus(page, "header select");
    await activity(page, "idle");
    check("focus is not taken back from elsewhere", (await focused(page)) === "language");
  },

  async "says how to check a fix"(page, check) {
    const challenge = () => page.run(() => document.querySelector(".challenge").textContent);
    await page.open({ scenario: "lesson answered" });
    check("not before the sandbox is open", !(await challenge()).includes("Save the file"));
    await page.open({ scenario: "lesson sandbox open" });
    check("saving is mentioned once it is open", (await challenge()).includes("Save the file"));
  },

  async "says what a key shares"(page, check) {
    const text = () => page.run(() => document.querySelector("#app > main").textContent);
    await page.open({ scenario: "welcome, no key" });
    check("before a key is added", (await text()).includes("sends Sarvam the function"));
    const privacy = await text();
    check("covers audio, optional excerpts and filtering limits", privacy.includes("transcription") && privacy.includes("Dynamic Topics") && privacy.includes("1,200") && privacy.includes("can miss secrets"));
    check("agent details are left out until connected", !(await text()).includes("closing message"));
    await page.open({ scenario: "connected, no key" });
    check("covers either connected agent", (await text()).includes("Claude Code or Codex") && (await text()).includes("closing message"));
    await page.open({ scenario: "no key" });
    check("folded at first, so what works without a key comes first", await page.run(() => !document.querySelector(".key-note details").open && document.querySelector(".key-note").innerText.includes("work without a key")));
    await click(page, "[data-focus=key-shares]");
    const topics = await page.run(() => document.querySelector(".topics").innerText);
    check("beside the topics too, which replace the welcome screen", topics.includes("sends Sarvam the function") && topics.includes("topic names"));
    await sleep(50);
    await page.run(() => preview.show({ agent: "working" }));
    check("a redraw leaves it open", await page.run(() => document.querySelector(".key-note details").open));
    await page.open({ scenario: "no folder" });
    check("not once there is a key", !(await text()).includes("sends Sarvam"));
  },

  async "leads a new learner to the example"(page, check) {
    const lit = () => page.run(() => [...document.querySelectorAll(".primary")].filter((button) => button.offsetParent).map((button) => button.dataset.focus.replace("chat-", "")).join());
    for (const scenario of ["welcome, no key", "empty", "restricted"]) {
      await page.open({ scenario });
      check(`${scenario}: the example is the one lit button`, (await lit()) === "example");
    }
    await page.open({ scenario: "welcome, no key" });
    check("without a folder there is nothing to connect", await page.run(() => !document.querySelector("[data-focus=connect]")));
  },

  async "brings a concept back when asked"(page, check) {
    const words = { english: ["Do you remember", "An example from Halo"], hinglish: ["yaad hai?", "Halo ka example"] };
    for (const [language, [offer, note]] of Object.entries(words)) {
      for (const scenario of ["recall due", "recall due beside topics"]) {
        const at = `${language}, ${scenario}`;
        await page.open({ scenario, language });
        check(`${at}: offers it`, await shows(page, ".recall h2", offer));
        check(`${at}: nothing opens by itself`, await page.run(() => !document.querySelector(".sample") && document.querySelector(".dock").hidden));
        await focus(page, "[data-focus=recall]");
        await page.run(() => preview.show());
        check(`${at}: a redraw keeps focus`, (await focused(page)) === "recall");
        await page.press("Enter");
        check(`${at}: asks for it`, (await lastSent(page)).type === "recall");
        check(`${at}: shows Halo's code`, (await shows(page, ".sample", "loadForecasts")) && (await shows(page, ".where", note)));
        check(`${at}: has no file to open`, await page.run(() => !document.querySelector("[data-focus=code]")));
        check(`${at}: the learner can type at once`, await page.run(() => document.activeElement.matches(".dock input")));
        check(`${at}: the offer goes`, await page.run(() => !document.querySelector(".recall")));
      }
    }
    await page.open({ scenario: "no folder" });
    check("nothing is offered when nothing is due", await page.run(() => !document.querySelector(".recall")));
  },

  async "goes back to the code"(page, check) {
    await page.open({ scenario: "lesson" });
    await focus(page, "[data-focus=code]");
    await page.press("Enter");
    check("asks for the lesson's code", (await lastSent(page)).type === "code");
    check("focus stays", (await focused(page)) === "code");
  },

  async "starts Chai Store offline and unlocks follow-ups with a key"(page, check) {
    for (const [scenario, start] of [["welcome, no key", "example"], ["no key", "chat-example"]]) {
      await page.open({ scenario });
      const button = `[data-focus=${start}]`;
      check("offers Chai Store without a key", await shows(page, button, "Chai Store without a key"));
      await focus(page, button);
      await page.press("Enter");
      check("the first answer can be typed immediately", await page.run(() => document.activeElement.matches(".dock input")));
      check("voice is unavailable without a key", await page.run(() => !document.querySelector(".mic").offsetParent));
      await page.run(() => document.querySelector(".dock input").value = "101");
      await page.press("Enter");
      check("the local answer is sent", (await lastSent(page)).text === "101");
      check("the fix is available", await shows(page, "[data-focus=sandbox]", "Try"));
      check("the form no longer invites typing", await page.run(() => !document.querySelector(".dock input").offsetParent));
      const addKey = "[data-focus=follow-up-key]";
      check("explains the key requirement", await shows(page, addKey, "Sarvam key"));
      await focus(page, addKey);
      await page.press("Enter");
      check("requests a key", (await lastSent(page)).type === "addKey");
      check("can ask a follow-up", await page.run(() => document.activeElement.matches(".dock input") && !!document.querySelector(".mic").offsetParent));
    }
  },

  async "offers a key where it is needed"(page, check) {
    const offer = () => page.run(() => [...document.querySelectorAll(".notice button")].filter((b) => b.offsetParent).map((b) => b.textContent).join());
    await page.open({ scenario: "lesson, no key" });
    check("adds a missing key", (await offer()) === "Add Sarvam key");
    await page.open({ scenario: "lesson, key rejected" });
    check("replaces a rejected key", (await offer()) === "Replace key");
    await focus(page, ".notice button");
    await page.press("Enter");
    check("asks for a key", (await lastSent(page)).type === "addKey");
    check("goes once it is solved", (await offer()) === "");
    check("focus moves to the text field", await page.run(() => document.activeElement.matches(".dock input")));
  },

  async "shows where an error is lost"(page, check) {
    await page.open({ scenario: "lesson swallowed error" });
    const lines = await page.run(() => [...document.querySelectorAll(".path code")].map((code) => code.textContent));
    check("in the order it happens", lines.length === 3 && lines[0].includes("charge") && lines[1].includes("catch") && lines[2].includes("paid"));
  },

  async "keeps its place after a key is added on the welcome screen"(page, check) {
    await page.open({ scenario: "welcome, no key" });
    await focus(page, "[data-focus=key]");
    await page.press("Enter");
    check("from the header", (await focused(page)) === "sound");
    await page.run(() => preview.show({ notice: "Sarvam did not accept the key.", noticeAboutKey: true }));
    await focus(page, ".notice button");
    await page.press("Enter");
    check("from a notice", (await focused(page)) === "sound");
  },
};
