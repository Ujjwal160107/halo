# Sidebar chat contract

[Start with the frontend brief](FRONTEND.md). Both the production panel and the browser preview use [the shared message types](../src/shared/view.ts) and [the same topic list](../src/webview/topic-list.ts).

## Host to panel

The host sends `{ type: "state", state: ViewState }` on initial readiness and subsequent changes. Read `state.chat` alongside `state.lesson`, `state.hasKey` and `state.language`. Render every snapshot independently. Avoid storing a second copy of the chat list.

| Chat state | What to show |
| --- | --- |
| Missing | Existing lesson or welcome screen. A local folder may be missing. |
| `restricted` | Explain that workspace trust is required. Keep the example available. |
| `loading` | Quiet local discovery status. No API call or key required. |
| `empty` | No recognized topics in recent project chats. Offer Refresh and the example. |
| `failed` | Local discovery failed. Offer Refresh. |
| `ready` | Find the item whose `id` equals `selected`. Render its labels and source. |

Example of the chat portion of a snapshot

```json
{
  "status": "ready",
  "selected": "codex/demo",
  "match": "recent",
  "chats": [
    { "id": "codex/demo", "source": "codex", "modified": 1798250400000, "labels": ["Redis", "Cache expiry", "API design"] },
    { "id": "claude/other", "source": "claude", "modified": 1798246800000, "labels": ["OAuth", "Authentication"] }
  ]
}
```

Treat IDs as opaque. Times are Unix milliseconds. The host sets `match` to `terminal` for an integrated terminal linked by a CLI hook, `title` for a unique active editor tab title match, `recent` for the latest eligible chat from the active provider or project, and `chosen` after manual selection. Never label a recent fallback as the active conversation.

`fresh` lists the labels of the selected chat that its newest messages brought. The host marks a label only when the newest excerpt mentions it and the one before did not, whatever name the model gives it. That comparison stays in memory and costs no request. The first scan of a chat marks nothing, and the marks go once the learner opens one of them or the chat changes.

For a ready snapshot, an absent `topic` means the learner can pick. A `topic` without `answer` or `error` means the request is in progress, and `stage` names the step that is running. The host sets it when a step really starts, so show it as it is and never on a timer. `rewriting` means the first draft was not good enough. Announce the request once, not each stage. Show the answer as text. A failed request has an `error`: `key`, `credits`, `busy`, `offline` or `rejected` (`SarvamFailure` in `shared/view.ts`). Offer key replacement for a key error and retry for a transient failure. Explain that Halo could not verify an answer when appropriate.

A checked quiz in `chat.study.quiz` has a temporary `quizId`. The host accepts the first valid option index for that showing and returns `picked: { index, right }`. The panel shows the reason and keeps the first choice on redraw. The host grades against its own copy and ignores stale IDs and later picks.

The progress list combines code concepts and workspace topics. The existing `recall` offer goes to the question due longest. For a chat topic the host returns `topicRecall: { title, language, quiz }` with a fresh quiz ID. Show the saved wording and use its language for feedback, even if the panel language has changed. Opening or answering this quiz needs no key, network request or active chat.

## Panel to host

Send one message per user action through the existing `postMessage` bridge.

| Action | Message |
| --- | --- |
| Rescan both eligible sources | `{ type: "refreshChats" }` |
| Pick another conversation | `{ type: "selectChat", id: chat.id }` |
| Explain a listed label | `{ type: "explainTopic", id: chat.id, topic: label }` |
| Ask about the explanation | `{ type: "askTopic", id, topic, text }` |
| Request a quiz | `{ type: "quizTopic", id, topic }` |
| Choose an option in a study or recall quiz | `{ type: "pickQuiz", quizId, index }` (zero-based) |
| Accept the current recall offer | `{ type: "recall" }` |
| Listen or replay | `{ type: "hearTopic", id, topic, index }` (0 for the explanation, then replies from 1) |
| Cancel pending speech | `{ type: "stopTopic", id, topic }` |
| A clip with `more` has started | `{ type: "clipPlaying", voice, part }`. The host then fetches the next one |
| The voice was stopped, or could not be played | `{ type: "voiceStopped", voice }`. The host fetches nothing more |
| Request the consent dialog | `{ type: "enableTopics" }` |
| No API key | `{ type: "addKey" }`, then let the learner pick again |
| Connect Claude Code | `{ type: "connect" }` |

The host reads a text aloud one paragraph at a time, as `{ type: "play", audio, voice, part, more }`. `voice` numbers one reading and `part` counts from 0 within it. A later part waits for the one before it, and is dropped once its voice was stopped or replaced. Part 0 replaces what is playing. The panel sends the numbers back, and the host ignores reports about an older voice or clip. `more` promises another clip. If that one cannot be made, the host sends the same message without `audio` and sets `study.problem`. Clips already fetched are used again for a replay.

Opening the view already triggers discovery. Avoid sending another refresh on every render. The host checks topic membership and ignores obsolete responses after switching chats. Chat topics are independent of the code lesson's `answer`, `next` and `sandbox` actions.

## Scope and privacy

VS Code workspace state holds the 100 most recently answered topics, matched by label without regard to case. Each record contains the label, language, progress status, status and review dates, recall step and the checked question, options, correct index and reason. The selected index and quiz ID live only for that showing. **Halo: Forget Topics Learned from Chats** removes these records after confirmation.

Discovery uses the first local workspace folder. Codex works independently. Claude chats require a connected project. The host refreshes while visible and follows integrated terminal sessions on Linux and macOS with approved hooks. It falls back to tab titles and then recency. The panel labels unmatched or disconnected chats and the last matched chat explicitly. The `finding` field explains keyword fallback. A manual choice persists across background scans until focus changes. Browser-only ChatGPT conversations are unavailable.

Keep transcript titles, raw messages, tool output, filesystem paths and secrets out of the topic UI. With Dynamic Topics enabled, the host can send up to 3,000 filtered characters from the selected chat to Sarvam during discovery. Treat labels as untrusted plain text. The host passes validated labels to Sarvam after selection and asks Prism to check the generated explanation. A successful check can still miss mistakes. Code-change lessons use their own data flow.
