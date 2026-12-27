# Sidebar QA and handoff

See the [release QA results](release/frontend-qa.md) for browser and VS Code coverage, synthetic screenshots and open review items.

## Browser tests with synthetic data

Run `node scripts/preview.mjs` and open the address it prints. It shows the real panel with [synthetic states](../test/webview/fixtures.ts), and menus for state, theme, width and language. Actions get a simulated reply; `preview.log` in the browser console lists what was sent.

Run `npm run test:webview` to check every state for clipping, overflow and contrast in each theme, width and language, and to
walk through the main flows by keyboard. It needs Chrome; set `CHROME` if it is not found.
Add words to run only the checks whose name contains one of them: `npm run test:webview -- "short panel" focus`. The
`concept:` states show each built-in question and reply in all three languages. Lessons with practice also have
`failed fix` and `fixed` states. Use the language menu inside Halo to switch languages mid-lesson.

Pass the [ready snapshot](CHAT-TOPICS.md) directly to your component. Use a local callback to capture actions. Click Redis and check that the action targets `codex/demo`. Render the same snapshot with `topic: "Redis"` to simulate loading. Then add `answer: "Redis can keep a copy of a recent result."` or `error: "offline"` to test each outcome separately. Switch to `claude/other`, clear the topic and answer, and confirm OAuth appears. Keep preview data out of the production bundle.

## Integrated test without credentials

Use the example snapshot in [the chat contract](CHAT-TOPICS.md) in a local render harness, or run the real extension with a temporary Codex directory on Linux or macOS. From the repository root after building, run the following in Bash.

```bash
demo=$(mktemp -d)
mkdir -p "$demo/project" "$demo/codex/sessions/2026/12/26"
node - "$demo" <<'JS'
const fs = require("node:fs");
const root = fs.realpathSync(process.argv[2]);
for (const [n, text] of ["Explain Redis caching and TTL", "How does OAuth login work?"].entries()) {
  const id = "01234567-1234-1234-1234-01234567890" + n;
  const rows = [
    { type: "session_meta", payload: { id, cwd: root + "/project" } },
    { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text }] } }
  ];
  const path = root + "/codex/sessions/2026/12/26/rollout-2026-12-26-" + id + ".jsonl";
  fs.writeFileSync(path, rows.map(row => JSON.stringify(row)).join("\n"));
  const time = new Date(Date.now() - n * 60000);
  fs.utimesSync(path, time, time);
}
JS
CODEX_HOME="$demo/codex" code --user-data-dir="$demo/profile" --extensions-dir="$demo/extensions" --extensionDevelopmentPath="$PWD" "$demo/project"
```

Use the empty demo folder you created. Open Halo in the development window. Trust only the demo folder if VS Code prompts. The fixture has two user messages and zero assistant replies. No real chat history or API key is needed. The isolated profile has its own settings.

## Acceptance checks

- [ ] Open Halo from the activity bar. Redis appears without running a command. The source says Codex and the match says most recent.
- [ ] Switch to the OAuth chat. Labels change and previous answer text disappears. Trigger Refresh to restore automatic selection.
- [ ] With no key, topic selection opens the secure key prompt. Cancel and confirm the panel remains usable.
- [ ] Simulate a pending topic, a long answer, an offline error and a rejected explanation with the contract fields. Confirm visible progress, readable wrapping and a retry path.
- [ ] Open the Chai Store example. Type half an answer, open chat topics and refresh. The unfinished answer and lesson stay intact.
- [ ] Reopen the sidebar, switch languages and navigate using Tab, Shift+Tab, Enter and Space. Check focus, contrast and clipping at narrow widths.
- [ ] Run `npm run check`. For the Linux integration suite use `xvfb-run -a npm run test:vscode`. A local VS Code executable can be specified with `HALO_VSCODE`.

For review, include dark and light screenshots with synthetic topics and note any missing states. Keep personal chat content and credentials out of screenshots.
