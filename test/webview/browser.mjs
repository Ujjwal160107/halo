/** Just enough of the Chrome DevTools Protocol to drive the preview, so the repo needs no browser library. */
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KEYS = { Enter: [13, "\r"], " ": [32, " "], Tab: [9] };
const SHIFT = 8;
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function findChrome() {
  const macApps = process.platform === "darwin" ? readdirSync("/Applications").filter((name) => /^Google Chrome( \d+)?\.app$/.test(name)) : [];
  const found = [
    process.env.CHROME,
    ...macApps.map((name) => `/Applications/${name}/Contents/MacOS/Google Chrome`),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].find((path) => path && existsSync(path));
  if (!found) throw new Error("Chrome was not found. Set CHROME to its path.");
  return found;
}

/** Starts Chrome with a throwaway profile. Nobody's real browser is touched. */
export async function launch(url, { sound = "no-user-gesture-required" } = {}) {
  const profile = await mkdtemp(join(tmpdir(), "halo-chrome-"));
  const chrome = spawn(findChrome(), [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--mute-audio",
    `--autoplay-policy=${sound}`,
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
  ]);
  const port = await new Promise((done, fail) => {
    let output = "";
    chrome.stderr.on("data", (data) => {
      output += data;
      const match = output.match(/ws:\/\/127\.0\.0\.1:(\d+)/);
      if (match) done(match[1]);
    });
    chrome.on("exit", () => fail(new Error(`Chrome did not start.\n${output}`)));
  });
  return {
    async newPage() {
      const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
      return connect(target.webSocketDebuggerUrl, url);
    },
    async close() {
      const gone = new Promise((done) => chrome.once("exit", done));
      chrome.kill();
      await gone;
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

async function connect(address, url) {
  const socket = new WebSocket(address);
  await new Promise((done) => (socket.onopen = done));
  const waiting = new Map();
  const errors = [];
  let id = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) waiting.get(message.id)(message);
    else if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails.exception?.description);
  };
  const call = (method, params = {}) =>
    new Promise((done) => {
      waiting.set(++id, done);
      socket.send(JSON.stringify({ id, method, params }));
    });

  await call("Runtime.enable");
  await call("Page.enable");
  await call("Emulation.setFocusEmulationEnabled", { enabled: true });
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

  /** Runs a function inside the page. It cannot see anything outside itself except its arguments. */
  async function run(fn, ...args) {
    const { result } = await call("Runtime.evaluate", { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "The page threw");
    return result.result.value;
  }

  async function until(fn, ...args) {
    for (const end = Date.now() + 6000; Date.now() < end; await sleep(30)) if (await run(fn, ...args).catch(() => false)) return true;
    return false;
  }

  return {
    errors,
    run,
    until,
    async open({ scenario = "ready", theme = "vscode-dark", width = 320, language = "english", height = 700 } = {}) {
      await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      const query = new URLSearchParams({ scenario, theme: `${theme} bare`, width, language });
      await call("Page.navigate", { url: `${url}?${query}` });
      const ready = await until((search) => location.search === search && !!document.querySelector(".topics") && document.fonts.status === "loaded", `?${query}`);
      if (!ready) throw new Error(`The preview did not load: ${query}`);
    },
    async press(key, { shift = false } = {}) {
      const [code, text] = KEYS[key];
      const event = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: code, modifiers: shift ? SHIFT : 0 };
      await call("Input.dispatchKeyEvent", { type: "keyDown", ...event, text });
      await call("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    },
  };
}
