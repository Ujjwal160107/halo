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

/** Counts what the announcer says from now on. */
const listen = (page) =>
  page.run(() => {
    window.said = [];
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes) for (const node of addedNodes) said.push(node.textContent);
    }).observe(document.querySelector("#app > p[role=status]") ?? document.body, { childList: true });
  });
const said = async (page) => (await sleep(30), page.run(() => window.said));

export const FLOWS = {
  async "accepting a topic recall moves to the first choice"(page, check) {
    await page.open({ scenario: "ready" });
    await page.run(() => preview.show({ recall: { title: "Redis" } }));
    await focus(page, "[data-focus=recall]");
    await page.run(() => preview.show({ recall: undefined, topicRecall: preview.scenarios["offline recall"].topicRecall }));
    check("first choice receives focus", await focused(page) === "recall-option-0");
  },

  async "offline recall keeps both drafts and uses the saved language"(page, check) {
    await page.open({ scenario: "answer", width: 240 });
    await page.run(() => {
      const quiz = { quizId: "review", question: "Cache?", options: ["Yes", "No"], correct: 0, reason: "TTL." };
      preview.show({ lesson: preview.scenarios.lesson.lesson });
      const field = document.querySelector("[data-focus=chat-question]");
      field.value = "unfinished question";
      document.querySelector("[data-focus=answer]").value = "lesson draft";
      field.focus();
      preview.show({ topicRecall: { language: "hindi", title: "Redis", quiz }, hasKey: false });
    });
    check("keeps focus in the open explanation", await focused(page) === "chat-question");
    await focus(page, "[data-focus=recall-option-0]");
    await page.press("Enter");
    check("immediate Hindi feedback", await shows(page, ".topic-recall", "बिल्कुल सही। TTL."));
    await page.run(() => preview.show({ language: "hinglish" }));
    check("keeps choice focus", await focused(page) === "recall-option-0");
    await click(page, "[data-focus=recall-option-1]");
    check("only one offline pick", await page.run(() => {
      const picks = preview.log.filter(message => message.type === "pickQuiz");
      return picks.length === 1 && picks[0].quizId === "review" && picks[0].index === 0;
    }));
    check("both drafts remain", await page.run(() =>
      document.querySelector("[data-focus=chat-question]").value === "unfinished question" &&
      document.querySelector("[data-focus=answer]").value === "lesson draft"));
    await page.run(() => {
      const { topicRecall } = preview.state();
      preview.show({ lesson: undefined, topicRecall: { ...topicRecall, language: "hinglish",
        quiz: { ...topicRecall.quiz, quizId: "next", picked: { index: 1, right: false } } } });
    });
    check("host restores a different answer beside topics", await shows(page, ".topics .topic-recall", "Sahi jawab hai"));
    await page.run(() => {
      const { topicRecall } = preview.state();
      preview.show({ chat: undefined, topicRecall: { ...topicRecall, language: "english",
        quiz: { ...topicRecall.quiz, quizId: "third", picked: undefined } } });
    });
    await click(page, "[data-focus=recall-option-0]");
    check("fresh recall works without chat", await shows(page, "main .topic-recall", "Correct. TTL."));
  },

  async "topic study keeps the draft when only chat metadata changes"(page, check) {
    await page.open({ scenario: "answer" });
    check("field, draft and focus survive the update", await page.run(() => {
      const field = document.querySelector("[data-focus=chat-question]");
      field.focus();
      field.value = "Can I reuse";
      const chat = structuredClone(preview.scenarios.answer.chat);
      chat.chats.find(item => item.id === chat.selected).modified += 10000;
      preview.show({ chat });
      return document.activeElement === field && field.value === "Can I reuse";
    }));
  },

  async "topic study with independent questions, quiz and playback"(page, check) {
    await page.open({ scenario: "answer", width: 240 });
    await page.run(() => {
      const field = document.querySelector("[data-focus=chat-question]");
      field.value = "Why not shorten the TTL?";
      field.focus();
    });
    await page.press("Enter");
    check("follow-up is independent of quiz", (await lastSent(page)).type === "askTopic");
    check("answers in place", await shows(page, ".topic-study", "more reads"));
    check("keeps keyboard focus", await focused(page) === "chat-question");
    await click(page, "[data-focus=chat-quiz]");
    await click(page, "[data-focus=chat-option-1]");
    check("explains wrong option", await shows(page, ".topic-study", "The correct answer is"));
    await click(page, "[data-focus=chat-option-0]");
    check("keeps the first verdict", await shows(page, ".topic-study", "The correct answer is"));
    check("sends just the first choice", await page.run(() => {
      const picks = preview.log.filter(message => message.type === "pickQuiz");
      return picks.length === 1 && picks[0].quizId === "study-demo" && picks[0].index === 1;
    }));
    await click(page, "[data-focus=chat-hear-0]");
    check("reads explanation", await speaking(page, true));
    await click(page, ".speaking button");
    check("stops", await speaking(page, false));
    await click(page, "[data-focus=chat-hear-1]");
    check("reads reply", (await lastSent(page)).index === 1 && await speaking(page, true));
    await page.run(() => window.dispatchEvent(new MessageEvent("message", { data: { type: "play", audio: "bad" } })));
    check("playback errors are visible", await shows(page, "p.notice", "Playback failed"));
    await click(page, "[data-focus=chat-hear-1]");
    check("replays", await speaking(page, true));
  },

  async "plays the clips of one text in order, without a gap or an overlap"(page, check) {
    await page.open({ scenario: "answer" });
    await page.run(() => {
      window.started = [];
      window.overlaps = 0;
      window.rows = 0;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        overlaps += started.filter((clip) => !clip.ended && !clip.paused).length;
        started.push(this);
        return play.call(this);
      };
      new MutationObserver((changes) => (rows += changes.length)).observe(document.querySelector(".speaking"), { attributeFilter: ["hidden"] });
      window.clip = ({ voice = 1, ...data }, seconds = 0.4) => window.dispatchEvent(new MessageEvent("message", { data: { type: "play", voice, ...data, audio: seconds ? preview.tone(seconds) : undefined } }));
      window.asked = (type) => preview.log.filter((message) => message.type === type).length;
    });
    const started = (count) => page.until((count) => window.started.length === count, count);
    const asked = (type) => page.run((type) => window.asked(type), type);
    await page.run(() => clip({ part: 0, more: true }, 1));
    check("the first starts at once", await speaking(page, true));
    check("then the next is asked for", await page.until(() => asked("clipPlaying") === 1));
    await page.run(() => clip({ part: 1, more: true }));
    check("the next waits its turn", await page.run(() => window.started.length === 1));
    check("and follows by itself", await started(2) && await page.until(() => asked("clipPlaying") === 2));
    await page.until(() => window.started[1].ended);
    check("Halo is still speaking while a late one loads", await page.run(() => !document.querySelector(".speaking").hidden));
    await page.run(() => clip({ part: 2 }));
    check("a late one plays when it arrives", await started(3));
    check("the row goes after the last", await speaking(page, false));
    check("it came and went once", await page.run(() => rows === 2));
    check("nothing overlapped", await page.run(() => overlaps === 0));
    check("the last asks for nothing", await asked("clipPlaying") === 2 && await asked("voiceStopped") === 0);

    await page.run(() => clip({ voice: 2, part: 0, more: true }));
    await speaking(page, true);
    await focus(page, ".speaking button");
    await page.press("Enter");
    check("stopping tells the host", await speaking(page, false) && await asked("voiceStopped") === 1);
    await page.run(() => clip({ voice: 2, part: 1 }));
    check("a clip that was on its way is dropped", await page.run(() => window.started.length === 4));

    await page.run(() => clip({ voice: 3, part: 0, more: true }));
    await speaking(page, true);
    await page.until(() => window.started[4].ended);
    await page.run(() => clip({ voice: 3, part: 1 }, 0));
    check("the wait ends when the next could not be made", await speaking(page, false));
    await page.run(() => (clip({ voice: 4, part: 0, more: true }), window.dispatchEvent(new MessageEvent("message", { data: { type: "play", voice: 4, part: 1, audio: "bad" } }))));
    check("a clip that cannot be played says so", await shows(page, "p.notice", "Playback failed") && await asked("voiceStopped") === 2);
    const reports = (type) => page.run((type) => preview.log.filter((message) => message.type === type).map(({ voice, part }) => [voice, part]), type);
    check("each report names its clip", JSON.stringify(await reports("clipPlaying")) === "[[1,0],[1,1],[2,0],[3,0]]");
    check("and its voice", JSON.stringify(await reports("voiceStopped")) === "[[2,null],[4,null]]");

    await page.run(() => clip({ voice: 5, part: 0, more: true }));
    await speaking(page, true);
    const before = await page.run(() => window.started.length);
    await page.run(() => clip({ voice: 4, part: 1 }));
    await page.until((n) => window.started[n - 1].ended, before);
    check("a late clip of an older voice is dropped", await page.run((n) => window.started.length === n, before));
  },

  async "asks about a topic aloud"(page, check) {
    const mic = "[data-focus=chat-mic]";
    const shown = (selector) => page.run((s) => !!document.querySelector(s)?.offsetParent, selector);
    const doing = (value) => page.until((v) => document.querySelector(".topic-form").dataset.activity === v, value);
    for (const width of [240, 460]) {
      await page.open({ scenario: "answer", width });
      check(`the mic is there beside an explanation at ${width}`, await shown(mic));
      await focus(page, mic);
      await listen(page);
      await page.press("Enter");
      check("asks the host", (await lastSent(page)).type === "micTopic" && !!(await lastSent(page)).topic);
      check("listens", await doing("listening"));
      check("says so once", (await said(page)).join() === "Listening…");
      check("shows the clock and real level", await shown(".topic-form .time") && await page.until(() => parseFloat(document.querySelector(".topic-form .meter i:last-child").style.height) > 12));
      check("nothing to type in meanwhile", !(await shown("[data-focus=chat-question]")) && !(await shown("[data-focus=chat-send]")));
      check("fits", await page.run(() => document.querySelector(".topics").scrollWidth <= document.querySelector(".topics").clientWidth));
      const before = await sentCount(page);
      await click(page, "[data-focus=chat-hear-0]");
      await click(page, "[data-focus=chat-quiz]");
      check("Halo does not talk or quiz over it", await sentCount(page) === before);
      check("focus stays on the mic", await focused(page) === "chat-mic");
      await page.press("Enter");
      check("works out what was said", await doing("transcribing"));
      check("the spoken question is in the chat", await shows(page, ".topic-study .you .bubble", "When should I not use a cache?"));
      check("focus is still there", await doing("idle") && await focused(page) === "chat-mic");
      check("it is named for asking", await page.run((s) => document.querySelector(s).getAttribute("aria-label"), mic) === "Ask by voice");
    }
  },

  async "never records a topic out of sight"(page, check) {
    const mic = "[data-focus=chat-mic]";
    const recording = () => page.run(() => preview.state().chat.study?.mic);
    const lesson = (asked) => page.run((asked) => preview.show({ lesson: { ...preview.scenarios.lesson.lesson, asked } }), asked);
    await page.open({ scenario: "answer" });
    await click(page, mic);
    await lesson(false);
    check("a lesson that arrives by itself leaves it on", await recording() === "listening" && await page.run((s) => !!document.querySelector(s).offsetParent, mic));
    await click(page, "[data-focus=chat-toggle]");
    await sleep(50);
    check("folding the topics closes it", (await lastSent(page)).type === "stopTopic" && !(await recording()));
    await page.open({ scenario: "answer" });
    await click(page, mic);
    await lesson(true);
    await sleep(50);
    check("a lesson they ask for closes it", (await lastSent(page)).type === "stopTopic" && !(await recording()));
    check("and nothing is asked", await page.run(() => !preview.log.some((message) => message.type === "askTopic")));
  },

  async "says when the topic mic is not ready, and keeps what it heard"(page, check) {
    await page.open({ scenario: "answer", width: 240 });
    const study = (change) => page.run((change) => preview.show({ chat: { ...preview.scenarios.answer.chat, study: { replies: [], ...change } } }), change);
    await listen(page);
    await study({ mic: "opening" });
    check("opening", await shows(page, ".topic-form .doing", "Opening the mic…"));
    check("no clock yet", await page.run(() => !document.querySelector(".topic-form .time").offsetParent));
    check("it can be stopped", await page.run(() => document.querySelector("[data-focus=chat-mic]").getAttribute("aria-label")) === "Done");
    await study({ mic: "listening" });
    check("then listening, each said once", (await said(page)).join() === "Opening the mic…,Listening…");
    await focus(page, "[data-focus=chat-mic]");
    await study({ pending: "question", heard: "Is it safe?" });
    check("their words show while Halo thinks", await shows(page, ".topic-study .you .bubble", "Is it safe?"));
    await study({ heard: "Is it safe?", problem: { kind: "question", reason: "busy" } });
    check("and are ready to send again", await page.run(() => document.querySelector("[data-focus=chat-question]").value) === "Is it safe?");
    check("focus moves to them", await focused(page) === "chat-question");
    await page.press("Enter");
    check("sends them", (await lastSent(page)).text === "Is it safe?");
  },

  async "shows the topic mic only when it is needed"(page, check) {
    const shown = () => page.run(() => !!document.querySelector("[data-focus=chat-mic]")?.offsetParent);
    await page.open({ scenario: "ready" });
    check("not on the list of topics", !(await shown()));
    await page.open({ scenario: "answer" });
    check("beside an explanation", await shown());
    await focus(page, "[data-focus=chat-question]");
    const type = (text) => page.run((value) => {
      const field = document.querySelector("[data-focus=chat-question]");
      field.value = value;
      field.dispatchEvent(new Event("input"));
    }, text);
    await type("Why");
    check("not while typing", !(await shown()));
    await type("");
    check("back when the field is empty", await shown());
    await type("Why?");
    await page.press("Enter");
    check("back once the question is answered", await shows(page, ".topic-study", "more reads") && await shown());
    await page.run(() => preview.show({ recordingSupported: false }));
    check("not where Halo cannot record", !(await shown()));
    await page.run(() => preview.show({ recordingSupported: true, hasKey: false }));
    check("not without a key", !(await shown()));
    await page.run(() => preview.show({ hasKey: true, chat: { ...preview.state().chat, study: { replies: [], problem: { kind: "mic", text: "I did not hear anything." } } } }));
    for (const activity of ["listening", "thinking"]) {
      await page.run((activity) => preview.show({ activity }), activity);
      check(`not while the lesson is ${activity}`, !(await shown()));
    }
    check("says why it did not work, in a bubble", await shows(page, ".topic-study .bubble > p.label:only-child", "I did not hear anything."));
  },

  async "compares both checkout schedules"(page, check) {
    await page.open({ scenario: "last item" });
    check("both read first", await shows(page, ".race li:nth-child(2)", "B reads stock 1"));
    check("two orders", await shows(page, ".race strong", "2 orders confirmed. Stock left 0."));
    await focus(page, "[data-focus=race-atomic]");
    await page.press("Enter");
    check("only one order", await shows(page, ".race strong", "1 order confirmed. Stock left 0."));
    check("B sees the decrement", await shows(page, ".race li:last-child", "B reads stock 0"));
    await page.run(() => preview.show({ language: "hinglish" }));
    check("mode survives language change", await shows(page, ".race li:last-child", "B ne stock 0 padha"));
    check("singular confirmation in Hinglish", await shows(page, ".race strong", "1 order confirm hua."));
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

  async "shows each step while it prepares, and reads out only the start"(page, check) {
    await page.open({ scenario: "ready", height: 420 });
    await listen(page);
    const stage = (stage, language = "english") => page.run((stage, language) =>
      preview.show({ language, chat: { ...preview.scenarios.ready.chat, topic: "Redis", stage } }), stage, language);
    await stage("reading");
    check("reading", await shows(page, ".topic-stage", "Reading the chat"));
    await page.run(() => {
      window.face = document.querySelector(".topic-result .avatar");
      document.querySelector(".topics").scrollTop = 0;
    });
    await stage("checking");
    check("checking", await shows(page, ".topic-stage", "Checking"));
    await focus(page, "[data-focus=chat-topic-0]");
    await page.run(() => {
      window.button = document.activeElement;
      window.moves = 0;
      for (const type of ["focusin", "focusout"]) document.addEventListener(type, () => moves++);
    });
    for (const next of ["reading", "checking", "rewriting", "checking"]) await stage(next);
    check("a step leaves the controls and their focus alone", await page.run(() => moves === 0 && button.isConnected && document.activeElement === button));
    await stage("rewriting");
    check("a second draft says so", await shows(page, ".topic-stage", "The first draft was not good enough"));
    check("nothing else moves", await page.run(() => document.querySelector(".topics").scrollTop === 0 && face.isConnected));
    const heard = await said(page);
    check("only the start is read out", heard.length === 1 && heard[0].includes("Redis"));
    await stage("translating", "hinglish");
    check("in their language", await shows(page, ".topic-stage", "Hinglish mein likh raha hoon"));
    await page.run(() => preview.show({ chat: preview.scenarios.answer.chat }));
    check("the step goes with the answer", await shows(page, ".topic-answer", "Redis") && await page.run(() => !document.querySelector(".topic-stage")));
  },

  async "points out new topics in words"(page, check) {
    await page.open({ scenario: "new topics", width: 240 });
    const names = () => page.run(() => [...document.querySelectorAll(".topic")].map((topic) => topic.textContent).join());
    check("only the new ones", (await names()) === "Redis New,Cache expiry,API design New");
    await page.run(() => preview.show({ language: "hinglish" }));
    check("in their language", (await names()).startsWith("Redis Naya"));
    await click(page, "[data-focus=chat-topic-0]");
    check("the name sent is the topic alone", (await lastSent(page)).topic === "Redis");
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

  async "says when the open chat was not found"(page, check) {
    await page.open({ scenario: "chat unmatched" });
    check("says it shows the most recent", await shows(page, ".chat-source", "Could not match your open chat. Showing the most recent,"));
    await page.open({ scenario: "chat disconnected" });
    check("says why", await shows(page, ".chat-source", "needs Claude Code connected"));
    check("one Connect button", await page.run(() => document.querySelectorAll("[data-focus=chat-connect]").length === 1));
    await click(page, "[data-focus=chat-connect]");
    check("asks to connect", (await lastSent(page)).type === "connect");
    await page.run(() => preview.show({ agent: "ready" }));
    check("still offered once an agent is ready", await page.run(() => !!document.querySelector("[data-focus=chat-connect]")));
  },

  async "says how topics were found"(page, check) {
    await page.open({ scenario: "topics off" });
    check("keywords only", await shows(page, ".topics", "Matched by keywords only."));
    await focus(page, "[data-focus=chat-enable-topics]");
    await page.press("Enter");
    check("asks to turn topics on", (await lastSent(page)).type === "enableTopics");
    await page.open({ scenario: "topics offline" });
    check("says the search failed", await shows(page, ".topics", "no connection. Showing keyword matches."));
    await focus(page, "[data-focus=chat-finding-retry]");
    await page.press("Enter");
    check("tries again", (await lastSent(page)).type === "refreshChats");
    await page.open({ scenario: "topics checking" });
    check("says it is reading", await shows(page, ".topics", "Reading the latest messages"));
    await click(page, ".topic");
    check("labels stay pickable", (await lastSent(page)).type === "explainTopic");
    await page.open({ scenario: "no labels" });
    check("says there are none", await shows(page, ".topics h1", "No topics in this chat yet."));
    check("no empty list, no claim of matches", await page.run(() => !document.querySelector(".topic-choices") && !document.querySelector(".topics").textContent.includes("keyword")));
    check("another chat can be picked", await page.run(() => !!document.querySelector(".chat-switcher select")));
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
    await page.run(() => (window.answer = document.querySelector(".topic-answer")));
    await page.run(() => preview.show({ language: "hinglish" }));
    check("the words change", await shows(page, ".topic-result", "AI"));
    check("the answer is not replaced, so it is not read out again", await page.run(() => answer.isConnected));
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
    check("a screen reader hears it", await shows(page, "#app > p[role=status]", "How many queries"));
    check("the learner can answer", await page.run(() => !document.querySelector(".dock").hidden));

    await page.open({ scenario: "empty" });
    await page.run(() => {
      window.question = preview.scenarios.lesson.lesson;
      preview.scenarios.lesson.lesson = preview.scenarios["lesson preparing"].lesson;
    });
    await focus(page, "[data-focus=example]");
    await page.press("Enter");
    check("a screen reader hears that Halo is writing", await shows(page, "#app > p[role=status]", "Looking at the code"));
    await page.run(() => preview.show({ lesson: window.question }));
    check("focus goes to the answer once there is a question", await page.run(() => document.activeElement?.dataset.focus === "answer"));
  },

  async "says which words a model wrote"(page, check) {
    const labels = () => page.run(() => [...document.querySelectorAll("main .label")].filter((label) => /AI/.test(label.textContent)).map((label) => label.textContent));
    await page.open({ scenario: "lesson live" });
    check("the question is labelled", (await labels()).join("|") === "Written by AI. It can be wrong.");
    await page.run(() => preview.show({ language: "hinglish" }));
    check("in Hinglish too", await shows(page, ".ask", "AI ne likha. Galti ho sakti hai."));
    await page.run(() => preview.show({ language: "hindi" }));
    check("in Hindi too", await shows(page, ".ask", "AI ने लिखा। गलती हो सकती है।"));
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
    await page.run(() => {
      window.sizeButton = document.querySelector("[data-focus=size-10]");
      sizeButton.focus();
    });
    await page.press("Enter");
    check("choosing a size leaves its button in place", await page.run(() => document.activeElement === sizeButton && sizeButton.getAttribute("aria-pressed") === "true"));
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
      await page.run(() => document.querySelector(".turns > :last-child").getBoundingClientRect().bottom <= document.querySelector("#app > main").getBoundingClientRect().bottom + 1),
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
    check("the last reply is scrolled past", await page.run(() => document.querySelector(".turns > :last-child").getBoundingClientRect().bottom < document.querySelector("#app > main").getBoundingClientRect().top));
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
    await page.open({ scenario: "lesson" });
    await page.run(() => (document.querySelector(".dock input").value = "101"));
    await focus(page, ".send");
    await page.press("Enter");
    await activity(page, "idle");
    check("also after the Send button", await page.run(() => document.activeElement.matches(".dock input")));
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

  async "explains optional chat sharing in every language"(page, check) {
    for (const language of ["english", "hinglish", "hindi"]) {
      await page.open({ scenario: "loading", language, width: 260 });
      const hint = await page.run(() => document.querySelector(".topics-body").innerText);
      check(language + " describes the opt-in service", hint.includes("Dynamic Topics") && hint.includes("Sarvam"));
    }
  },

  async "keeps concept diagrams behind the question and shows the effect of a fix"(page, check) {
    await page.open();
    const questions = await page.run(() => preview.lessons.filter(name => !name.includes(",")));
    for (const scenario of questions) {
      await page.open({ scenario, width: 260 });
      check(scenario, await page.run(() => !!document.querySelector("main h1") && !document.querySelector(".turns > *, .picture, .challenge")));
    }
    for (const [concept, before, after] of [["n-plus-one", "101", "2"], ["sequential-requests", "100", "1"]]) {
      await page.open({ scenario: `concept: ${concept}, fixed`, language: "hindi" });
      check(concept + " shows the new cost", await shows(page, ".total b", after));
      check(concept + " keeps the old cost", await shows(page, ".total .was", before));
      check(concept + " respects reduced motion", await page.run(() => document.getAnimations().length === 0));
    }
  },

  async "switches the whole concept lesson without losing the answer"(page, check) {
    await page.open({ scenario: "concept: swallowed-error", width: 260 });
    const switchTo = (language) => page.run((value) => {
      const menu = document.querySelector("[data-focus=language]");
      menu.focus();
      menu.value = value;
      menu.dispatchEvent(new Event("change"));
    }, language);
    const visible = () => page.run(() => document.querySelector("main").innerText);
    check("the question starts without a reply, hint or diagram", await page.run(() => !document.querySelector(".turns > *, .picture, .challenge")));
    await page.run(() => document.querySelector(".dock input").value = "sendInvite");
    await switchTo("hindi");
    check("Hindi question and file location", (await visible()).includes("कैसे पता चलेगा") && (await visible()).includes("लाइन 4"));
    check("draft stays intact", await page.run(() => document.querySelector(".dock input").value === "sendInvite"));
    await focus(page, "[data-focus=reveal]");
    await page.press("Enter");
    await activity(page, "idle");
    const hindi = await visible();
    check("feedback and code path belong to this question", hindi.includes("खाली catch") && hindi.includes("mailer.send") && hindi.includes("Sandbox इस file"));
    await switchTo("hinglish");
    const roman = await visible();
    check("only Halo changes language", roman.includes("पता नहीं") && roman.includes("Khaali catch") && roman.includes("Sandbox is file"));
    await switchTo("english");
    check("the same lesson in English", (await visible()).includes("sendInvite") && (await visible()).includes("empty catch"));
    check("the menu keeps focus", (await focused(page)) === "language");
  },

  async "says what a key shares"(page, check) {
    const text = () => page.run(() => document.querySelector("#app > main").textContent);
    await page.open({ scenario: "welcome, no key" });
    check("before a key is added", (await text()).includes("sends Sarvam the function"));
    const privacy = await text();
    check("covers audio, optional excerpts and filtering limits", privacy.includes("transcription") && privacy.includes("Dynamic Topics") && privacy.includes("3,000") && privacy.includes("can miss secrets"));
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

  async "leads a new learner to their own project"(page, check) {
    const lit = () => page.run(() => [...document.querySelectorAll(".primary")].filter((button) => button.offsetParent).map((button) => button.dataset.focus.replace("chat-", "")).join());
    for (const [scenario, button] of [["welcome, no key", "open-folder"], ["empty", "connect"], ["restricted", ""]]) {
      await page.open({ scenario });
      check(`${scenario}: one lit button at most`, (await lit()) === button);
      check(`${scenario}: the example is still there, quietly`, await page.run(() => document.querySelector("[data-focus=example]").className === "link"));
    }
    await page.open({ scenario: "free offered, empty" });
    check("free access leads to their agent and nowhere else", (await lit()) === "connect" && await page.run(() => !document.querySelector(".topics [data-focus=example]")));
    await page.open();
    check("not beside the topics of a real chat", await page.run(() => ![...document.querySelectorAll("[data-focus=example]")].some((b) => b.offsetParent)));
    await page.open({ scenario: "welcome, no key" });
    check("without a folder there is nothing to connect", await page.run(() => !document.querySelector("[data-focus=connect]")));
    await click(page, "[data-focus=open-folder]");
    check("opens a project", (await lastSent(page)).type === "openFolder");
  },

  async "starts free without talking about keys"(page, check) {
    const text = () => page.run(() => document.querySelector("#app").innerText);
    for (const [language, start, own] of [["english", "Start free", "Add your own key"], ["hinglish", "Free mein shuru karo", "Apni key daalo"], ["hindi", "Free में शुरू करो", "अपनी key डालो"]]) {
      await page.open({ scenario: "free offered", language });
      check(`${language}: offers it`, await shows(page, "[data-focus=key]", start));
      check(`${language}: says what goes through Halo's server`, (await page.run(() => document.querySelector(".key-note details").textContent)).includes("3,000"));
      await click(page, "[data-focus=chat-topic-0]");
      check(`${language}: a topic starts it`, (await lastSent(page)).type === "addKey");
      check(`${language}: the offer goes`, await page.run(() => !document.querySelector("[data-focus=key]")));
      await page.open({ scenario: "free used up", language });
      check(`${language}: a used-up day offers a key`, await shows(page, "[data-focus=chat-key]", own));
    }
    await page.open({ scenario: "free offered" });
    check("no mention of adding a Sarvam key", !(await text()).includes("Sarvam key"));
  },

  async "brings a concept back when asked"(page, check) {
    const words = { english: ["Do you remember", "An example from Halo"], hinglish: ["yaad hai?", "Halo ka example"], hindi: ["याद है?", "Halo का example"] };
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
    for (const [scenario, start] of [["welcome, no key", "example"]]) {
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

  async "keeps focus when the pressed button goes"(page, check) {
    const inField = () => page.run(() => document.activeElement.matches(".dock input"));
    await page.open({ scenario: "lesson" });
    await focus(page, "[data-focus=reveal]");
    await page.press("Enter");
    await activity(page, "idle");
    check("I don't know leads to the text field", await inField());
    await page.open({ scenario: "lesson, no key" });
    await focus(page, "[data-focus=reveal]");
    await page.press("Enter");
    await activity(page, "idle");
    check("or to the key when that is needed next", (await focused(page)) === "follow-up-key");
    await page.open({ scenario: "lesson" });
    await focus(page, "[data-focus=reveal]");
    await page.press("Enter");
    await focus(page, "[data-focus=language]");
    await activity(page, "idle");
    check("not if they moved elsewhere", (await focused(page)) === "language");
    await page.open({ scenario: "lesson sandbox open" });
    await focus(page, "[data-focus=sandbox]");
    await page.run(() => preview.show({ lesson: preview.scenarios["lesson fixed"].lesson }));
    check("a fix leads to Finish", (await focused(page)) === "next");
    await page.press("Enter");
    check("finishing leads to the example", (await focused(page)) === "example");
    await page.open({ scenario: "lesson fixed" });
    await page.run(() => preview.show({ chat: preview.scenarios.ready.chat }));
    await focus(page, "[data-focus=next]");
    await page.press("Enter");
    check("or to the first topic", (await focused(page)) === "chat-topic-0");
    await page.open({ scenario: "lesson fixed" });
    await focus(page, "[data-focus=next]");
    await page.run(() => preview.show({ lesson: { ...preview.scenarios.lesson.lesson, id: "another" } }));
    check("a new lesson starts at the text field, not on Skip", await inField());
    await page.run(() => (document.activeElement.blur(), document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })), preview.show()));
    check("clicking away is respected", await page.run(() => document.activeElement === document.body));
  },

  async "waits for the learner to come back from the editor"(page, check) {
    await page.open({ scenario: "lesson sandbox open" });
    await focus(page, "[data-focus=sandbox]");
    await page.run(() => {
      document.hasFocus = () => false;
      preview.show({ lesson: preview.scenarios["lesson fixed"].lesson });
    });
    check("focus is not taken from the editor", await page.run(() => document.activeElement === document.body));
    await page.run(() => (delete document.hasFocus, window.dispatchEvent(new Event("focus"))));
    check("it is there on return", (await focused(page)) === "next");

    await page.open({ scenario: "lesson" });
    await click(page, "[data-focus=hear]");
    await speaking(page, true);
    await focus(page, ".speaking button");
    await page.run(() => {
      document.hasFocus = () => false;
      document.querySelector(".speaking button").click();
    });
    await speaking(page, false);
    check("nor when Halo stops talking", await page.run(() => document.activeElement === document.body));
    await page.run(() => (delete document.hasFocus, window.dispatchEvent(new Event("focus"))));
    check("the mic is there on return", await onMic(page));

    await page.open({ scenario: "long answer" });
    await focus(page, "[data-focus=chat-topic-0]");
    await page.run(() => {
      document.querySelector(".topics").scrollTop = 420;
      document.hasFocus = () => false;
      preview.show({ lesson: preview.scenarios.lesson.lesson });
    });
    const scrolled = () => page.run(() => document.querySelector(".compact .topics-body").scrollTop);
    const before = await scrolled();
    await page.run(() => (delete document.hasFocus, window.dispatchEvent(new Event("focus"))));
    check("they are back on the topic", (await focused(page)) === "chat-topic-0");
    check("and at the line they were reading", before > 0 && (await scrolled()) === before);
  },

  async "keeps an explanation open when a lesson arrives"(page, check) {
    const top = () => page.run(() => Math.round(document.querySelector(".topic-answer").getBoundingClientRect().top - (document.querySelector(".compact .topics-body") ?? document.querySelector(".topics")).getBoundingClientRect().top));
    const arrive = () => page.run(() => preview.show({ lesson: preview.scenarios.lesson.lesson }));
    const isOpen = () => page.run(() => !document.querySelector(".topics-body").hidden);
    await page.open({ scenario: "long answer" });
    await focus(page, "[data-focus=chat-topic-0]");
    await page.run(() => (document.querySelector(".topics").scrollTop = 450));
    const before = await top();
    await arrive();
    check("the answer stays open", await isOpen());
    check(`at the same line (${before}, ${await top()})`, Math.abs((await top()) - before) <= 1);
    check("focus stays on the topic", (await focused(page)) === "chat-topic-0");
    await page.open({ scenario: "answer" });
    await arrive();
    check("one that was further down moves up into view", (await top()) < 60);
    await page.open({ scenario: "explaining" });
    await arrive();
    check("so does one still being prepared", await isOpen());
    await page.open();
    await arrive();
    check("topics fold when nothing is being read", !(await isOpen()));
    for (const start of ["recall"]) {
      await page.open({ scenario: "recall due beside topics" });
      await page.run(() => preview.show({ chat: preview.scenarios.answer.chat }));
      await focus(page, `.topics [data-focus=${start}]`);
      await page.press("Enter");
      check(`${start}: topics fold for a lesson they asked for`, !(await isOpen()));
      check(`${start}: the learner can type`, await page.run(() => document.activeElement.matches(".dock input")));
    }
  },

  async "folds only for a lesson the learner asked for"(page, check) {
    const isOpen = () => page.run(() => !document.querySelector(".topics-body").hidden);
    const show = (lesson) => page.run((change) => preview.show({ lesson: change && { ...preview.scenarios.lesson.lesson, ...change } }), lesson);
    await page.open({ scenario: "answer" });
    await show({});
    check("a lesson that arrives by itself leaves them open", await isOpen());
    await show({ asked: true });
    check("asking for the lesson that is open folds them", !(await isOpen()));
    await click(page, ".topics-toggle");
    await show({ asked: true });
    check("only once", await isOpen());
    await show({ id: "race", asked: true });
    check("and again for another one", !(await isOpen()));
  },

  async "starts each explanation with a fresh quiz and question box"(page, check) {
    await page.open({ scenario: "answer" });
    await click(page, "[data-focus=chat-quiz]");
    await click(page, "[data-focus=chat-option-0]");
    await page.run(() => (document.querySelector("[data-focus=chat-question]").value = "half a question"));
    await page.run(() => preview.show({ language: "hindi" }));
    check("quiz feedback switches to Hindi", await shows(page, ".topic-study", "बिल्कुल सही।"));
    check("a new language keeps the choice and the draft", await page.run(() =>
      !!document.querySelector(".topic-study [aria-pressed=true]") && document.querySelector("[data-focus=chat-question]").value === "half a question"));
    await page.run(() => {
      const { chat } = preview.state();
      preview.show({ chat: { ...chat, answer: "Another explanation.", study: undefined } });
    });
    check("a new explanation keeps neither", await page.run(() =>
      !document.querySelector(".topic-study [aria-pressed=true]") && document.querySelector("[data-focus=chat-question]").value === ""));
    await page.run(() => preview.show({ chat: { ...preview.state().chat, answer: undefined } }));
    check("nothing to study without an explanation", await page.run(() => !document.querySelector(".topic-study").offsetParent));
  },

  async "shows and announces only the latest study problem"(page, check) {
    await page.open({ scenario: "answer" });
    await listen(page);
    const study = (change) => page.run((change) => {
      preview.show({ chat: { ...preview.state().chat, study: { replies: [], ...change } } });
    }, change);
    const notice = () => page.run(() => document.querySelector(".topic-study .bubble > p.label:only-child")?.textContent ?? "");
    await study({ problem: { kind: "question", reason: "rejected" } });
    check("the question failed", (await notice()).includes("could not verify"));
    await study({ loadingVoice: 0 });
    check("the question error clears as the clip loads", (await notice()) === "");
    await study({ problem: { kind: "voice", reason: "rejected" } });
    const playback = await notice();
    check("the voice failure replaces the question error", playback.startsWith("Playback failed"));
    await page.run(() => preview.show(structuredClone(preview.state())));
    const heard = await said(page);
    check("both errors are spoken once, in order", heard.length === 2 && heard[0].includes("could not verify") && heard[1] === playback);
    await study({});
    check("a successful retry leaves no error", (await notice()) === "");
  },

  async "talks about free access under a topic too"(page, check) {
    await page.open({ scenario: "answer" });
    const study = (freeAccess) => page.run((freeAccess) => {
      const { chat } = preview.state();
      preview.show({ freeAccess, chat: { ...chat, study: { replies: [], problem: { kind: "question", reason: "credits" } } } });
    }, freeAccess);
    await study("on");
    check("free lessons are used up", await shows(page, ".topic-study", "Today's free lessons are used up"));
    check("and offers their own key", await shows(page, "[data-focus=chat-study-key]", "Add your own key"));
    await study(undefined);
    check("with a key it is about credits", await shows(page, ".topic-study", "Your Sarvam credits have run out"));
  },

  async "names the line in the middle of a sentence"(page, check) {
    for (const [language, words] of [["english", "orders.ts, line 14"], ["hinglish", "orders.ts, line 14"], ["hindi", "orders.ts, लाइन 14"]]) {
      await page.open({ scenario: "lesson", language });
      check(language, (await page.run(() => document.querySelector("[data-focus=code]").textContent)) === words);
    }
  },

  async "shows Halo beside everything it says"(page, check) {
    /** The words that are visible, in a bubble and beside Halo's face. */
    const said = (selector) => page.run((selector) => [...document.querySelectorAll(selector)]
      .filter((element) => element.offsetParent && element.closest(".says")?.querySelector(":scope > .avatar")?.alt === "Halo" && element.closest(".bubble"))
      .map((element) => element.textContent).join(" | "), selector);
    await page.open({ scenario: "lesson answered" });
    check("the question is in a bubble", await page.run(() => !!document.querySelector("main .ask > .mascot + .bubble h1")));
    check("its reply", (await said(".turns p")).length > 0);
    check("the challenge", (await said(".challenge h2")).length > 0);
    check("the learner has a bubble and no face", await page.run(() => !!document.querySelector(".turns .you > .bubble") && !document.querySelector(".you .avatar")));
    await page.open({ scenario: "lesson fixed" });
    check("the fix result", (await said(".challenge h2")).includes("That works"));
    await page.open({ scenario: "explaining" });
    check("while it prepares", (await said(".topic-result p")).includes("Redis"));
    await page.open({ scenario: "error: busy" });
    check("when it cannot explain", (await said(".topic-result p")).length > 0);
    await page.open({ scenario: "answer" });
    check("an explanation", (await said(".topic-result .topic-answer")).includes("Redis"));
    await page.run(() => preview.show({ chat: { ...preview.scenarios.answer.chat, study: {
      replies: [{ question: "When should I not cache?", answer: "When it must be fresh." }],
      quiz: { quizId: "expiry", question: "What if it expires?", options: ["It is loaded again", "It stays", "It crashes"], correct: 0, reason: "It is gone." },
    } } }));
    check("a follow-up answer", (await said(".topic-study .topic-answer")).includes("must be fresh"));
    check("the learner's question", await shows(page, ".topic-study .you .bubble", "When should I not cache?"));
    check("a quiz question and no verdict yet", (await said(".topic-study b, .topic-study .bubble > p:not(.topic-answer)")) === "What if it expires?");
    await page.run(() => document.querySelector("[data-focus=chat-option-1]").click());
    check("a verdict", (await said(".topic-study .bubble > p:not(.topic-answer)")).includes("The correct answer is"));
    const study = (study) => page.run((study) => preview.show({ chat: { ...preview.scenarios.answer.chat, study } }), study);
    await study({ replies: [], pending: true });
    check("while it thinks", (await said(".topic-study p")).includes("Thinking"));
    await study({ replies: [], problem: { kind: "question", reason: "key" } });
    check("when it cannot answer", (await said(".topic-study p")).length > 0);
    check("the key button is outside the bubble", await page.run(() => !!document.querySelector("[data-focus=chat-study-key]").offsetParent && !document.querySelector(".bubble [data-focus=chat-study-key]")));
    await study({ replies: [] });
    check("no empty bubble", await page.run(() => [...document.querySelectorAll(".topic-study .bubble")].every((bubble) => !bubble.offsetParent)));
  },

  async "brings a quiz verdict into view"(page, check) {
    for (const height of [600, 900]) {
      await page.open({ scenario: "answer", height });
      await page.run(() => preview.show({ chat: { ...preview.scenarios.answer.chat, study: { replies: [], quiz: {
        quizId: "expiry", question: "What if it expires?", options: ["It is loaded again", "It stays", "It crashes"], correct: 0, reason: "It is gone.",
      } } } }));
      await page.run(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await page.run(() => document.querySelector("[data-focus=chat-option-1]").click());
      check(`${height}px tall`, await page.run(() => {
        const verdict = [...document.querySelectorAll(".topic-study .says")].find((message) => message.textContent.includes("The correct answer is")).getBoundingClientRect();
        const panel = document.querySelector(".topics").getBoundingClientRect();
        return verdict.top >= panel.top && verdict.bottom <= panel.bottom + 1;
      }));
    }
  },

  async "says a topic's quiz and replies once, and offers a key"(page, check) {
    await page.open({ scenario: "answer" });
    await listen(page);
    await focus(page, "[data-focus=chat-quiz]");
    await page.press("Enter");
    check("focus moves from the quiz button to its first option", (await focused(page)) === "chat-option-0");
    await page.press("Enter");
    const heard = await said(page);
    check("the question, then how it went", heard.length === 2 && heard[0].startsWith("What if") && heard[1].startsWith("Correct"));
    const study = (change) => page.run((change) => {
      const { chat } = preview.state();
      preview.show({ chat: { ...chat, study: { ...chat.study, loadingVoice: undefined, ...change } } });
    }, change);
    await study({ loadingVoice: 0 });
    await study({});
    check("not again when only the voice changes", (await said(page)).length === 2);
    check("the choice is still marked", await shows(page, ".topic-study [aria-pressed=true]", ""));
    check("no live region inside the study", await page.run(() => !document.querySelector(".topic-study [role=status], .topic-study [aria-live]")));
    for (const problem of [{ kind: "quiz", reason: "credits" }, { kind: "voice", reason: "key" }]) {
      await study({ problem });
      check(`a key can be replaced after: ${problem.reason}`, await shows(page, "[data-focus=chat-study-key]", "Replace key"));
    }
    await study({ problem: { kind: "voice", reason: "busy" } });
    check("but not when Sarvam is busy", await page.run(() => !document.querySelector("[data-focus=chat-study-key]")));
  },

  async "says each topic and total once"(page, check) {
    await page.open({ scenario: "ready" });
    await listen(page);
    await click(page, "[data-focus=chat-topic-0]");
    await shows(page, ".topic-answer", "Redis");
    const heard = await said(page);
    check("that it is on its way, then the answer", heard.length === 2 && heard[1].startsWith("Redis can keep"));
    await page.run(() => (preview.show({ language: "hinglish" }), preview.show()));
    check("not again in a new language", (await said(page)).length === 2);
    await page.run(() => {
      const { chat } = preview.state();
      preview.show({ chat: { status: "loading" } });
      preview.show({ chat });
    });
    check("not again after a refresh", (await said(page)).length === 2);
    await page.open({ scenario: "lesson answered" });
    await listen(page);
    await click(page, "[data-focus=size-1000]");
    check("a new total and its wait", (await said(page)).join() === "1,001 queries. Simulated DB wait at 10 ms per query, one at a time. 10,010 ms");
    await page.run(() => preview.show());
    check("not on a redraw", (await said(page)).length === 1);
    await page.run(() => preview.show({ lesson: undefined }));
    check("nothing is left for the next screen", await page.run(() => document.querySelector("#app > p[role=status]").textContent === ""));
    await page.open({ scenario: "last item" });
    await listen(page);
    await click(page, "[data-focus=race-atomic]");
    check("who gets the last item", (await said(page)).join().startsWith("1 order confirmed"));
    check("no live region inside what is redrawn", await page.run(() => !document.querySelector("main [aria-live], main [role=status], .topic-result[aria-live]")));
    await page.open({ scenario: "listening" });
    const writes = await page.run(async () => {
      let count = 0;
      new MutationObserver(() => count++).observe(document.querySelector(".doing"), { childList: true, characterData: true, subtree: true });
      preview.show();
      await new Promise((done) => setTimeout(done, 20));
      return count;
    });
    check("the voice status is not written again on a redraw", writes === 0);
  },

  async "announces each reply and result once"(page, check) {
    await page.open({ scenario: "lesson" });
    check("the announcer is outside what is redrawn", await page.run(() => !!document.querySelector("#app > p[role=status]")));
    await listen(page);
    await click(page, "[data-focus=reveal]");
    await activity(page, "idle");
    check("a reply, once", (await said(page)).length === 1 && (await said(page))[0].startsWith("Exactly right"));
    await page.run(() => (preview.show(), preview.show({ language: "hindi" }), preview.show({ language: "english" })));
    check("not again on a redraw or a new language", (await said(page)).length === 1);
    const result = (checks) =>
      page.run((n) => {
        const { lesson } = preview.scenarios["lesson sandbox open"];
        preview.show({ lesson: { ...lesson, turns: [], challenge: { ...lesson.challenge, status: "still-there", message: "The query is still in the loop.", checks: n } } });
      }, checks);
    await result(1);
    await result(1);
    check("a failed fix, once", (await said(page)).filter((text) => text.includes("still in the loop")).length === 1);
    await result(2);
    check("and again after another save", (await said(page)).filter((text) => text.includes("still in the loop")).length === 2);
    await page.run(() => preview.show({ lesson: preview.scenarios["lesson fixed"].lesson }));
    check("a fix that works", (await said(page)).at(-1).includes("That works"));
    await page.open({ scenario: "welcome, no key" });
    check("the welcome heading is a heading", await page.run(() => !document.querySelector("main h1").hasAttribute("role")));
    await listen(page);
    await page.run(() => preview.show({ agent: "working" }));
    check("says the agent is working", (await said(page)).join().includes("Your agent is working"));
  },

  async "starts the race from the sidebar"(page, check) {
    for (const [scenario, name] of [["welcome, no key", "race"], ["empty", "race"]])
      for (const language of ["english", "hinglish", "hindi"]) {
        await page.open({ scenario, language, width: 260 });
        await focus(page, `[data-focus=${name}]`);
        await page.press("Enter");
        check(`${scenario}, ${language}: asks for the race`, await page.run(() => preview.log.some((message) => message.type === "raceExample")));
        check(`${scenario}, ${language}: opens stock.ts, ready to type`, (await shows(page, ".where", "stock.ts")) && (await page.run(() => document.activeElement.matches(".dock input"))));
      }
  },

  async "connects either agent"(page, check) {
    const offers = () => page.run(() => [...document.querySelectorAll("[data-focus^=chat-connect]")].filter((b) => b.offsetParent).map((b) => b.dataset.focus).join());
    for (const language of ["english", "hinglish", "hindi"])
      for (const [name, type] of [["chat-connect", "connect"], ["chat-connect-codex", "connectCodex"]]) {
        await page.open({ scenario: "empty", language, width: 240 });
        await focus(page, `[data-focus=${name}]`);
        await page.run(() => (preview.answers.cancel = true));
        await page.press("Enter");
        check(`${language}: sends ${type}`, (await lastSent(page)).type === type);
        check(`${language}: cancelling ${type} keeps the place`, (await focused(page)) === name && (await offers()) === "chat-connect,chat-connect-codex");
        await page.run(() => (preview.answers.cancel = false));
        await page.press("Enter");
        check(`${language}: both go once ${type} is done, and focus stays in the panel`, (await offers()) === "" && !!(await focused(page)));
      }
    for (const scenario of ["restricted", "welcome, no key"]) {
      await page.open({ scenario });
      check(`${scenario}: nothing to connect`, (await offers()) === "");
    }
  },

  async "hides the mic where it cannot record"(page, check) {
    const state = () => page.run(() => ({ mic: !!document.querySelector(".mic").offsetParent, hint: document.querySelector("#app > main").innerText.includes("cannot record") }));
    for (const recordingSupported of [true, false])
      for (const hasKey of [true, false]) {
        await page.open({ scenario: "lesson" });
        await page.run((change) => preview.show(change), { recordingSupported, hasKey });
        const { mic, hint } = await state();
        check(`supported ${recordingSupported}, key ${hasKey}`, mic === (recordingSupported && hasKey) && hint === (!recordingSupported && hasKey));
      }
    await page.open({ scenario: "no recording" });
    await click(page, "[data-focus=hear]");
    check("the question can still be heard", await speaking(page, true));
    await focus(page, ".speaking button");
    await page.press("Enter");
    await speaking(page, false);
    check("stopping it leads to the text field", await page.run(() => document.activeElement.matches(".dock input")));
    await page.run(() => preview.show({ activity: "listening" }));
    check("a recording can always be stopped", (await state()).mic);
    await page.open({ scenario: "lesson answered" });
    await page.run(() => (preview.show({ activity: "listening" }), preview.show({ hasKey: false })));
    check("even when the key is removed meanwhile", (await state()).mic);
    await page.run(() => preview.show({ activity: "idle" }));
    check("then it asks for a key", await page.run(() => !!document.querySelector("[data-focus=follow-up-key]").offsetParent));
    await page.open({ scenario: "lesson" });
    await page.run(() => preview.show({ recordingSupported: true, notice: "Halo needs sox or ffmpeg to record." }));
    check("a missing recorder still says so beside the mic", (await state()).mic && (await shows(page, ".notice", "needs sox")));
  },
};
