<img src="media/mascot.png" width="96" alt="Halo, a pixel-art guardian angel">

# Halo

**Your AI writes the code. Halo teaches you what it wrote.**

Halo is a live teacher for people who build with Claude Code or Codex. Keep working in your own
project. Halo picks up the concepts from your real chat, explains them out loud in Hinglish, Hindi
or English, takes your questions and gives you a quick quiz. Built with Sarvam AI for the
Sarvam Year-End Hackathon.

![Halo in VS Code explaining an N+1 query](docs/screenshot.png)

**[Try a recorded lesson in your browser](https://ujjwal160107.github.io/halo/)**, with Halo's voice and no install or key.

## Start in your own project

1. Download the `.vsix` from [Releases](https://github.com/Ujjwal160107/halo/releases) and install it: **Extensions → … → Install from VSIX**.
2. Open a project where you use Claude Code or Codex, and click the Halo icon in the activity bar.
3. Run **Halo: Add Sarvam API Key** from the command palette. The voice and lessons from your chats need one.
4. Press **Connect Claude Code** or **Connect Codex**, read what is shared and agree.
5. Chat with your agent as usual. Pick a topic when it appears, listen, ask a question, take the quiz.

A build with free access needs no key: requests go through [Halo's own server](server/README.md), which has a daily limit.

## How a chat lesson works

1. **Notice.** Your agent mentions caching, a queue or a race condition. The topic appears in the sidebar, marked as new.
2. **Listen.** Halo explains it with the example from your chat. It shows each step while it prepares, and starts speaking after the first paragraph is ready.
3. **Ask.** Speak or type your own question.
4. **Quiz.** One what-if question. Your first answer counts.
5. **Remember.** The topic joins your progress, and Halo asks you again days later, without using your key.

## How a code lesson works

1. **Notice.** Claude Code, Codex, Cursor or you save a JavaScript or TypeScript file. Halo reads it on your machine.
2. **Predict.** Halo asks one question about your code. Answer by voice or by typing.
3. **See why.** Halo explains out loud, draws the cost and marks the lines.
4. **Fix it.** Try the fix in a copy. Halo checks it each time you save. Your project is never edited.
5. **Remember.** Three days after you understand a concept, Halo offers one question on it with a small example of its own. Get it right and the next one waits longer.

| Concept | What Halo looks for |
|---|---|
| N+1 query | A database read inside a loop over a list |
| SQL injection | User input joined into a query string |
| Swallowed error | An empty `catch` |
| Waiting one by one | `await fetch` inside a loop |
| Race condition | Reading a product and writing its stale stock minus one to the same record |
| Missing index | A Prisma `findMany` or `findFirst` that filters on one column the schema does not index |
| Missing idempotency | A Stripe payment in a hand-written retry, with no idempotency key or a new one per attempt |

The missing index lesson needs exactly one `.prisma` file in the project, which Halo reads on your machine. It skips
booleans, enums, several conditions and operators. It reads the schema, not your database, so it cannot see indexes
added by hand and does not measure speed.

The idempotency lesson covers `create` on Stripe payment intents, charges and transfers. The retry must be visible in the
same function, in one of two shapes:

- A loop that stops after success, whose `catch` only logs, waits, or gives up after a number of tries.
- A callback passed to `retry`, `pRetry`, `withRetry` or `backOff`.

Halo stays quiet when the code filters errors, looks for an earlier payment, or builds the options or key in a way it
cannot read, such as `keyFor(order)` inside the retry. It does not report a key shared by every order. It cannot tell an
order id from a customer id, so check that your key is new for each purchase. It does not see retries made by queues,
webhooks or users clicking twice.

## Try the last-item race

Run **Halo: Try the Last Item Race** from the VS Code command palette. Predict how many writes can succeed when two shoppers read the same stock of one. Switch between the two schedules after answering. Both can end with zero stock, so compare the number of confirmations.

In the practice copy, use one conditional `updateMany` with `where: { id, stock: { gt: 0 } }` and `data: { stock: { decrement: 1 } }`. Confirm the purchase only when the returned count is one. The exercise uses simulated inventory. On project files Halo looks for a narrow Prisma-style `findUnique` and `update` pattern in one block. It cannot infer all transaction or locking guarantees.

## Learn from a chat

Open the Halo sidebar in a trusted local project. It automatically shows topics from local Codex chats and connected Claude Code chats. Halo tries to match the active editor tab by title. If there is no unique match it shows the most recent eligible chat from that provider or project. Use the switcher to correct it. Halo watches for saved messages while the sidebar is visible. Halo starts with local keywords. With your permission, Sarvam picks topics from recent messages and explains how they relate to what you discussed.

### Follow an integrated terminal

Run **Halo: Connect Codex** or **Halo: Connect Claude Code** once per project. Reconnect older Claude installations to upgrade the hooks. Review the [Codex hooks](https://learn.chatgpt.com/docs/hooks) in `/hooks` and approve the Halo commands. Start or resume the CLI in a VS Code terminal. On Linux and macOS, Halo matches the hook process to the terminal shell using process IDs. Look for **Active terminal**. For external terminals, unavailable process information or sessions without hooks, check the title or recency label and switch chats if needed. Halo reads saved chats, never terminal scrollback.

The hooks report session start, file edits and turn completion. Codex lessons use successful `apply_patch` additions and updates. Shell writes may only trigger ordinary file detection. Use the corresponding Disconnect command to remove Halo's entries. Keep machine-specific hook commands out of commits.

### Learn from recent messages

After you add a key, Halo asks once per trusted local workspace whether to send short, redacted pieces of the selected chat to Sarvam. If you already have a key, it asks when you open the sidebar. Choosing **No** or closing the dialog keeps local keywords and general explanations. Halo remembers earlier choices too. Use **Halo: Enable Dynamic Topics** or **Halo: Disable Dynamic Topics** to change your choice.

With **Yes**, Sarvam suggests up to three terms from the chat. If it finds none or the request fails, Halo uses local keywords. Pick a topic and Halo explains it like a mentor would: what happens in your case, the idea behind it and one tip, in about half a minute. Ask your own follow-up below the explanation or choose **Quick quiz** for two choices and feedback. **Listen** reads the explanation or a reply aloud and replays it after you stop. Turn off automatic speech in the header to read quietly. If filtering leaves no text, the explanation is general. Sarvam checks the answer against the excerpt, but it can still make mistakes. See the [live results](docs/release/live-topics.md).

For panel development see the [frontend brief](docs/FRONTEND.md), [message contract](docs/CHAT-TOPICS.md) and [QA fixtures](docs/FRONTEND-QA.md).

### Codex

To filter to Codex, run **Halo: Learn from Codex Chat**. This command works independently of Claude Code. It checks up to 500 recently written local session headers and reads up to ten matching chats. Tool-heavy chats may need up to 8 MiB of recent history. Select a topic for a Sarvam explanation. Chats stored exclusively on the ChatGPT website are outside this flow.

## Connect Claude Code

Run **Halo: Connect Claude Code** in a trusted project. Open Halo or run **Halo: Learn from Claude Chat** to pick a topic before Claude writes any code. Halo checks recent local chats for technical keywords. If it cannot match a Claude editor tab by title, choose a saved chat by its keywords and time. A Sarvam key is needed for the explanation. Dynamic discovery is optional.

In this repository, type `/halo` inside Claude Code to ask Claude itself for topics from the current conversation. This project skill uses your Claude allowance. It works independently of the VS Code connection.

For code changes, Halo waits while Claude works, reads its
closing message and the code it changed, and teaches the one idea most worth knowing: a cache
that goes stale, a race condition, a missing check. These lessons work in most languages.

A model writes them, so Halo is strict: the lesson must point at a real line that Claude wrote,
and Prism has to agree that the answer matches the code. Lessons that fail are never shown. The
rest are marked as AI-written, because they can still be wrong.

## Try it

Use VS Code 1.101 or later. If you have the .vsix file, open Extensions, select **… → Install from VSIX**, and choose the file. You can skip the build steps.

To build from source, install Node 24 and run the following commands.

```sh
git clone https://github.com/Ujjwal160107/halo
cd halo
npm ci
npm run package
code --install-extension halo-mentor-0.1.0.vsix
```

Then, from the command palette:

1. **Halo: Add Sarvam API Key** turns on voice and personal explanations. Halo still teaches without a key, using built-in lessons.
2. **Halo: Try the Chai Store Example** opens a small sample project, for when you have no agent chat yet.

Voice needs `arecord`, `sox` or `ffmpeg` installed. On Windows, type your answers for now.

## Where Sarvam fits

| Product | Job |
|---|---|
| Saaras v4 | Hears code-mixed answers, with your function names as key terms |
| Prism | Judges answers given in your own words, and checks AI-written lessons against the code |
| Token Factory (GLM 5.3) | Writes a lesson from what your agent just did, and teaches the topics found in your chats |
| Sarvam 105B | Writes questions and explanations from your code, and answers follow-up questions |
| Transliterate | Shows spoken Hindi in Roman script when the model's own Roman text does not match |
| Bulbul v4 Flash | Speaks |

For the seven built-in concepts, Halo finds the pattern locally and computes the numbers. It can grade simple counts and recognise “I don’t know” offline. With a key, Prism can also grade answers in your own words, and a model writes the question, the explanation and the replies from your code. When the answer is a number, code asks the question and the model only adds a short scene before it. Halo's rules and Prism check the text, and the built-in words are used when it fails. It can still be wrong, so a question with AI-written words is labelled. See the [live results](docs/release/live-lessons.md). Follow-up answers are generated and are not checked.

## Privacy

- Without a key or free access, nothing leaves your machine.
- Free access starts only after you agree. It sends the same things as a key does, listed below, through Halo's own server to Sarvam. The server does not save or log them. It keeps how much each network address used that day, to hold the daily limit. Stop with **Halo: Stop Free Access**.
- With a key, Halo sends Sarvam the function being discussed and your answers. In a workspace you have not trusted, it sends nothing until you answer or press a button. Secret filtering can miss sensitive content.
- For general explanations, Halo sends topic names. With Dynamic Topics enabled and the sidebar visible, Halo also sends Sarvam up to 3,000 filtered characters from the last four messages of the selected chat for discovery, explanation, follow-ups and checking. Questions you type, the explanation and up to three recent exchanges can go to Sarvam for follow-ups. Quizzes use the explanation, and playback sends the text to speak. Choosing a quiz answer stays local. The selection can be automatic. Filtering can miss private text. New excerpts and explanations use API credits. Repeated scans reuse recent discovery results. If you turn it off, a request that is waiting to be tried again is not sent.
- After your first pick, Halo keeps up to 100 recently answered chat topics locally in VS Code’s workspace state for this project. It saves the label, language, progress status, status and review dates, recall step, and the quiz you saw (question, options, correct option and reason). It saves no chat excerpt, transcript, explanation, file path, chat ID or chosen option with that progress. Recall works offline. Run **Halo: Forget Topics Learned from Chats** and confirm to delete these records while keeping your chats and code progress.
- Connected code lessons can send the closing message and matched code to Sarvam. Halo adds three hooks to `.claude/settings.local.json` or `.codex/hooks.json` for the selected provider.
- The microphone is on only while you are answering. Halo sends voice recordings to Sarvam for transcription and does not save them locally.
- Your key is kept in VS Code's secret storage.

## Status

[Checkpoint 2 demo and integration notes](docs/checkpoints/checkpoint-2.md) · [Roadmap](docs/ROADMAP.md)

Every Sarvam product above has been run against the live API. A real microphone, Cursor, macOS and
Windows are still untested. The bundled Chai Store orders exercise runs the practice copy in QuickJS after the source check.
It checks 10 and 100 orders, repeated buyers and two database calls per run. The last-item exercise checks concurrent purchases against a simulated inventory. Other exercises use static checks.
The simulator needs Node's TypeScript stripping, which VS Code has from version 1.101.

## Team

| | |
|---|---|
| [@Antra1705](https://github.com/Antra1705) | Frontend and interface |
| [@Ujjwal160107](https://github.com/Ujjwal160107) | Backend and Sarvam integration |

## Development

| Command | What it does |
|---|---|
| `npm run check` | Types, unit tests and build |
| `npm run test:vscode` | Runs Halo inside a real VS Code |
| `npm run test:site` | Plays the recorded lesson on the browser page in `site/`. `node scripts/site.mjs` builds it |
| `npm run build && CALL_LIMIT=40 node --env-file=.env dist/topic-check.js english` | [Writes chat lessons live](docs/release/live-topics.md) from made-up chats. Uses Sarvam credits |
| `npm run smoke` | Uses Sarvam credits and requires `SARVAM_API_KEY` |
| `npm run evaluate -- --held-out` | [Checks grading](docs/release/grading.md) using Sarvam credits and `SARVAM_API_KEY` |

[Product requirements](docs/PRD.md) · [Design](DESIGN.md) · [Architecture](docs/ARCHITECTURE.md)

MIT licence. Fonts are under the [SIL Open Font License](media/fonts/OFL.txt).
