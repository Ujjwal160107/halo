# Architecture

## Shape

```
┌────────────────────────── VS Code extension host ──────────────────────────┐
│                                                                             │
│  src/extension   watcher · highlights · sandbox · panel · key storage       │
│        │                                                                    │
│        ▼                                                                    │
│  src/app         Session: owns lesson state, decides what happens next      │
│        │                         │                                          │
│        ▼                         ▼                                          │
│  src/core        concepts,   src/app/mentor   grades and explains           │
│                  facts,          │                                          │
│                  progress        ▼                                          │
│                              src/sarvam ───────────► api.sarvam.ai          │
└──────────┬──────────────────────────────────────────────────────────────────┘
           │ ViewState (one way) · FromView (other way)  
           ▼
      src/webview   draws state, plays audio, holds no logic and no key
```

| Layer | Knows about | Must not know about |
|---|---|---|
| `core` | Source text, concepts, lessons | VS Code, network |
| `sarvam` | HTTP contracts | Lessons, VS Code |
| `app` | Lesson flow, the ports it needs | VS Code, HTTP |
| `extension` | VS Code | Teaching rules |
| `webview` | Rendering | API keys, teaching rules |

## Adding a concept

One file in `src/core/concepts/` implementing `Concept`, and one line in `registry.ts`:

- `detect` finds it in a parsed file
- `lesson` returns the question, facts, explanation, picture and challenge
- `stillDoesTheJob` tells a real fix from deleted code
- `callsAfterFix` (optional) counts what the edited code costs, for the "after" picture

Nothing else changes. No branch elsewhere mentions a concept by name.

## Where each Sarvam product earns its place

| Product | Job | If it fails |
|---|---|---|
| **Saaras v4** (`codemix`, with identifiers as `keyterms`) | Hears the answer | Ask the learner to type |
| **Prism** (`sarvam-prism`, one choice question) | Grades free-form answers | Lesson continues ungraded |
| **Sarvam 105B** (`sarvam-105b-conversations`) | Explains, and answers follow-ups | Built-in explanation |
| **Transliterate** | Shows spoken Hindi in Roman script | Show Devanagari |
| **Bulbul v4 Flash** | Speaks | Text only |

## Decisions

| Decision | Why | Cost |
|---|---|---|
| Static analysis finds concepts, not the LLM | Fast, free, private, testable, no invented line numbers | Only finds patterns we wrote |
| Numbers are graded in code | A model should not judge whether 101 = 101 | Number words fall through to Prism |
| 105B writes Devanagari, then we transliterate | Bulbul needs native script to pronounce Hindi; the panel shows Roman | One extra call |
| Non-reasoning 105B variant | A silent pause ruins a conversation | Less depth, so facts are supplied |
| Microphone in the extension host | VS Code webviews cannot use the microphone | Needs `arecord`, `sox` or `ffmpeg`; Windows is typed-only for now |
| File watcher first, agent hooks later | Works with every agent on day one | Cannot tell whether a person or an agent made the edit |
| Skip retry loops, paging loops and minified files | They look like N+1 but are not. Found by scanning about 1,400 real files | Misses some real problems, which beats teaching something false |
| Watch new folders directly | VS Code misses files written into a folder in the same instant it is created, which agents do often | One extra folder read |
| Whole-state messages to the webview | One render path, no drift | Slightly more data per update |
| Plain DOM in the webview | One screen does not need a framework | Hand-written rendering |

## Data

| Data | Where | Leaves the machine |
|---|---|---|
| Sarvam key | VS Code SecretStorage | Only to `api.sarvam.ai` |
| Concept progress | VS Code global state: concept id, status, date | No |
| Skipped and finished lessons | VS Code workspace state | No |
| Sandbox copies | Extension storage folder | No |
| Discussed function, secrets removed | Memory | To Sarvam, only with a key |
| Recording | Memory | To Sarvam, only when the mic is used |

## Failure rules

- Every network call has a timeout. 429, 502 and 503 are retried once.
- Any Sarvam failure falls back to the built-in lesson and says so in plain words.
- A reply that arrives after the learner moved to another lesson is dropped.
- A file that does not parse is skipped silently; agents save half-finished files all the time.

## Testing

| Level | Covers |
|---|---|
| Unit (`npm test`) | Concepts, fixes, grading, session flow, Sarvam request shapes against a fake server |
| Real VS Code (`npm run test:vscode`) | Activation, detection from an external write, highlights, sandbox |
| Live (`npm run smoke`) | Every Sarvam product with a real key |
