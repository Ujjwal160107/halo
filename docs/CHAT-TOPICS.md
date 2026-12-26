# Sidebar chat contract

[Start with the frontend brief](FRONTEND.md). This is the target interface. Check [view.ts](../src/shared/view.ts) for the types available on your branch. If the chat fields are pending, use the example below in an isolated renderer with a local callback that records actions. Once integrated, use the shared types and the existing webview bridge.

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

Treat IDs as opaque. Times are Unix milliseconds. The host sets `match` to `title` for a unique active editor tab title match, `recent` for the latest eligible chat from the active provider or project, and `chosen` after manual selection. Never label a recent fallback as the active conversation.

For a ready snapshot, an absent `topic` means the learner can pick. A `topic` without `answer` or `error` means the request is in progress. Show the answer as text. A failed request has an `error`: `key`, `credits`, `busy`, `offline` or `rejected` (`SarvamFailure` in `shared/view.ts`). Offer key replacement for a key error and retry for a transient failure. Explain that Halo could not verify an answer when appropriate.

## Panel to host

Send one message per user action through the existing `postMessage` bridge.

| Action | Message |
| --- | --- |
| Rescan both eligible sources | `{ type: "refreshChats" }` |
| Pick another conversation | `{ type: "selectChat", id: chat.id }` |
| Explain a listed label | `{ type: "explainTopic", id: chat.id, topic: label }` |
| No API key | `{ type: "addKey" }`, then let the learner pick again |
| Connect Claude Code | `{ type: "connect" }` |

Opening the view already triggers discovery. Avoid sending another refresh on every render. The host checks topic membership and ignores obsolete responses after switching chats. Chat topics are independent of the code lesson's `answer`, `next` and `sandbox` actions.

## Scope and privacy

Discovery uses the first local workspace folder. Codex works independently. Claude chats require a connected project. A terminal, external app or sidebar may expose no tab title. The host then uses recency. Reopening the panel or refreshing repeats detection. Browser-only ChatGPT conversations are unavailable.

Keep transcript titles, raw messages, tool output, filesystem paths and secrets out of the topic UI. The host passes catalog labels to Sarvam after selection and asks Prism to check the generated explanation. A successful check can still miss mistakes. Code-change lessons use their own data flow.
