# Final submission

Copy for the final form. The form is not open yet, so match these to its questions.

**Team** Doublepacketmaggi · **Project** Halo · **Track** Resolution 04, Learn a New Skill

**One line** Halo is a live teacher inside VS Code. It asks you about the code your AI just wrote, out loud, in Hinglish, Hindi or English.

## The problem

Everyone has AI now, so people skip the learning part and go straight to building. Honestly, fair enough. If you spend months learning before you touch anything real, you get left behind. But then your app goes live and you're looking at code you never understood. We think the best way to learn is while you're building something for production. The trouble is, nobody is sitting next to you to teach you when that happens.

## What we built

So we built that teacher. Halo sits in VS Code while you work with Claude Code, Codex or on your own. It reads the code that was just written and asks you about it. What happens when 100 orders load? What if two people buy the last item at the same second?

You answer by speaking or typing. Halo talks you through how that plays out in production, draws it, and gives you a safe copy to practise on. It checks your fix each time you save. A few days later it asks you one question again, to see if it stuck.

## How it uses Sarvam

| Product | What it does in Halo |
|---|---|
| Bulbul v4 Flash | Halo's voice |
| Saaras v4 | Hears code-mixed answers, with your function names as hints |
| Sarvam 105B | Explains, and answers follow-up questions |
| Prism | Judges answers given in your own words, and checks AI-written lessons against the code |
| GLM 5.3 on Token Factory | Writes lessons about what your agent just did, and teaches topics from your chats with a quiz and follow-up answers |
| Transliterate | Shows spoken Hindi in Roman script for Hinglish readers |

## How it works

For seven concepts, code finds the pattern and works out the facts on your machine. Sarvam does the teaching. That split matters because a model can sound sure and still be wrong about code. The other lessons are written by a model, so Prism checks each one against the code and Halo labels it as AI-written.

Halo also teaches without a key, using built-in lessons. Your project files are never edited.

## What it cannot do yet

- Built-in lessons cover JavaScript and TypeScript. Lessons about an agent's work cover more languages, but have no practice copy.
- On Windows you can type answers but not speak them.
- AI-written lessons can still be wrong, which is why they are labelled.

## Links

- Code: https://github.com/Ujjwal160107/halo
- Installer: _add after the release_
- Demo: _add after recording_
