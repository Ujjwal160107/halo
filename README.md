<img src="media/mascot.png" width="96" alt="Halo, a pixel-art guardian angel">

# Halo

**Your AI writes the code. Halo teaches you what it wrote.**

Halo is a VS Code extension for people learning to build software with AI coding agents.
It spots a concept in the code you just generated, asks you to predict what happens, then
explains it in Hinglish using your own lines. Built with Sarvam AI for the Sarvam Year-End
Hackathon.

![Halo in VS Code explaining an N+1 query](docs/screenshot.png)

## How a lesson works

1. **Notice.** Claude Code, Codex, Cursor or you save a JavaScript or TypeScript file. Halo reads it on your machine.
2. **Predict.** Halo asks one question about your code. Answer by voice or by typing.
3. **See why.** Halo explains out loud, draws the cost and marks the lines.
4. **Fix it.** Try the fix in a copy. Halo checks it each time you save. Your project is never edited.

| Concept | What Halo looks for |
|---|---|
| N+1 query | A database read inside a loop over a list |
| SQL injection | User input joined into a query string |
| Swallowed error | An empty `catch` |
| Waiting one by one | `await fetch` inside a loop |

## Learn from a chat

Open the Halo sidebar in a trusted local project. It automatically shows topics from local Codex chats and connected Claude Code chats. Halo tries to match the active editor tab by title. If there is no unique match it shows the most recent eligible chat from that provider or project. Use the switcher to correct it. Reopen the panel or choose Refresh to rescan. Choosing a topic starts the Sarvam request.

For panel development see the [frontend brief](docs/FRONTEND.md), [message contract](docs/CHAT-TOPICS.md) and [QA fixtures](docs/FRONTEND-QA.md).

### Codex

To filter to Codex, run **Halo: Learn from Codex Chat**. This command works independently of Claude Code. It checks up to 100 recent local Codex session headers, then looks for topics in the last MiB of matching project chats. Select a topic for a Sarvam explanation. Only catalog keywords leave your machine. Chats stored exclusively on the ChatGPT website are outside this flow.

## Connect Claude Code

Run **Halo: Connect Claude Code** in a trusted project. Open Halo or run **Halo: Learn from Claude Chat** to pick a topic before Claude writes any code. Halo checks recent local chats for technical keywords. If it cannot match a Claude editor tab by title, choose a saved chat by its keywords and time. A Sarvam key is needed for the explanation. Only the suggested keywords and your selection go to Sarvam for this feature.

In this repository, type `/halo` inside Claude Code to ask Claude itself for topics from the current conversation. This project skill uses your Claude allowance. It works independently of the VS Code connection.

For code changes, Halo waits while Claude works, reads its
closing message and the code it changed, and teaches the one idea most worth knowing: a cache
that goes stale, a race condition, a missing check. These lessons work in most languages.

A model writes them, so Halo is strict: the lesson must point at a real line that Claude wrote,
and Prism has to agree that the answer matches the code. Lessons that fail are never shown. The
rest are marked as AI-written, because they can still be wrong.

## Try it

You need Node 24 and VS Code 1.90 or later.

```sh
git clone https://github.com/Ujjwal160107/halo
cd halo
npm ci
npm run package
code --install-extension halo-mentor-0.1.0.vsix
```

Then, from the command palette:

1. **Halo: Try the Chai Store Example** opens a small chai store with one lesson in each service.
2. **Halo: Add Sarvam API Key** turns on voice and personal explanations. Halo still teaches without a key, using built-in lessons.

Voice needs `arecord`, `sox` or `ffmpeg` installed. On Windows, type your answers for now.

## Where Sarvam fits

| Product | Job |
|---|---|
| Saaras v4 | Hears code-mixed answers, with your function names as key terms |
| Prism | Judges answers given in your own words, and checks AI-written lessons against the code |
| Token Factory (GLM 5.3) | Writes a lesson from what Claude Code just did |
| Sarvam 105B | Explains, and answers follow-up questions |
| Transliterate | Shows spoken Hindi in Roman script |
| Bulbul v4 Flash | Speaks |

For the four built-in concepts, code finds the problem and works out the numbers. The model only chooses the words, and
Halo drops an explanation that contains a number it cannot account for.

## Privacy

- Without a key, nothing leaves your machine.
- With a key, Halo sends Sarvam the function being discussed, with things that look like secrets removed, plus your answers.
- Picking a chat topic sends only topic names from that chat, never what was said in it.
- If you connect Claude Code, its closing message and the code it changed are sent too. Halo adds two hooks to `.claude/settings.local.json`, and **Halo: Disconnect Claude Code** removes them.
- The microphone is on only while you are answering. Recordings are not saved.
- Your key is kept in VS Code's secret storage.

## Status

[Checkpoint 2 demo and integration notes](docs/checkpoints/checkpoint-2.md) · [Roadmap](docs/ROADMAP.md)

Every
Sarvam product above has been run against the live API. A real microphone, Cursor, macOS and
Windows are still untested. The bundled Chai Store orders exercise runs the practice copy in QuickJS after the source check.
It checks 10 and 100 orders, repeated buyers and two database calls per run. Other exercises use static checks.
The simulator needs a VS Code extension host with Node’s TypeScript stripping support.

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
| `SARVAM_API_KEY=... npm run smoke` | Calls every Sarvam product once, using credits |

[Product requirements](docs/PRD.md) · [Design](DESIGN.md) · [Architecture](docs/ARCHITECTURE.md)

MIT licence. Fonts are under the [SIL Open Font License](media/fonts/OFL.txt).
