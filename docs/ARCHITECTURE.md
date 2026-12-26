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

## Lessons from an agent's work

```
Claude/Codex ─hook──► event file ──► AgentLink ──► Companion ──► LessonWriter ──► Session
                      (private        (this window's   (quiet while    GLM 5.3 writes,
                       folder)        project only)    agent works)   Prism checks
```

A lesson is dropped unless its line is one the agent wrote, its numbers appear in the code,
message or question, and Prism is at least 0.8 sure the answer matches the code. That limit came
from ten hand-labelled lessons about one file: four right ones scored 0.86 or more, and all six
wrong ones were rejected. It is a small sample, so written lessons are labelled as AI-made.

These lessons have no sandbox challenge, because Halo cannot check an arbitrary fix yet.

## Where each Sarvam product earns its place

| Product | Job | If it fails |
|---|---|---|
| **Saaras v4** (`codemix`, with identifiers as `keyterms`) | Hears the answer | Ask the learner to type |
| **Prism** (`sarvam-prism`, one choice question) | Grades free-form answers | Lesson continues ungraded |
| **Prism** again | Checks written lessons against the code | The lesson is not shown |
| **Token Factory** (`glm5.3`, low effort) | Writes lessons about the agent's work | Built-in concepts still work |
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
| File watcher for every agent, hooks for Claude Code and Codex | Adds turn boundaries for connected CLIs | Two paths to keep working |
| Hooks write files instead of calling a server | Needs no port, with a short hook timeout | Shared by all windows, so each takes only its own project |
| GLM 5.3 writes, 105B talks | 105B answered faster but got code behaviour wrong too often | Lessons take a few seconds |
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

## Chai Store behaviour check

Only a saved practice copy of the bundled orders lesson enters the simulator after the static check passes. A child process strips TypeScript and imports, then evaluates the exercise in a QuickJS WebAssembly context with a fake database. The guest has no Node bindings. The child receives no Sarvam key. QuickJS has a 16 MiB heap budget, a 650 ms interrupt deadline and a bounded job queue. The parent stops the child after 3.5 seconds.

The test uses repeated customers and compares order IDs, customer IDs and names for 10 and 100 orders. It expects two database calls per size. A later save supersedes an earlier check. Unsupported APIs and timeouts leave the exercise open. This is a teaching fixture for the bundled database methods. It does not measure real database latency or verify arbitrary applications.
