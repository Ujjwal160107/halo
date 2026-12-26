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

## Connect Claude Code

Run **Halo: Connect Claude Code** in a project. Halo then waits while Claude works, reads its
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
- If you connect Claude Code, its closing message and the code it changed are sent too. Halo adds two hooks to `.claude/settings.local.json`, and **Halo: Disconnect Claude Code** removes them.
- The microphone is on only while you are answering. Recordings are not saved.
- Your key is kept in VS Code's secret storage.

## Status

Phase 1 of the [roadmap](docs/ROADMAP.md) is built, along with the Claude Code connection. Every
Sarvam product above has been run against the live API. A real microphone, Cursor, macOS and
Windows are still untested. Fixes are checked by reading the code. Running it comes next.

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
