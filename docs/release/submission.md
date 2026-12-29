# Final submission

Answers in the order of the [final form](https://tally.so/r/GeLR4p). Due 29 December 2026, 11:59 PM IST. Only the team leader submits.

**Team or solo** Team · **Team name** Doublepacketmaggi · **Names and emails** the ones you registered with

**Project name** Halo · **Track** Learn a New Skill

## Your project in one line

Halo is a live teacher inside VS Code. It picks up the concepts from your own Claude Code or Codex chat and teaches them out loud, in Hinglish, Hindi or English.

## What problem does it solve, and for whom?

It is for people who build with AI coding agents.

Everyone has AI now, so people skip the learning part and go straight to building. Honestly, fair enough. If you spend months learning before you touch anything real, you get left behind. But then your app goes live and you're looking at code you never understood. We think the best way to learn is while you're building something for production. The trouble is, nobody is sitting next to you to teach you when that happens.

So we built that teacher.

## How does it work?

Halo sits in VS Code next to Claude Code or Codex. When your chat brings up something like caching or a race condition, the topic shows up in Halo. Pick it, and Halo explains it out loud using the example from your own chat. You can ask your own question by speaking or typing, then take a quick quiz. A few days later it asks you again, to see if it stuck.

It also teaches from the code itself. What happens when 100 orders load? What if two people buy the last item at the same second? Halo talks you through how that plays out in production, draws it, and gives you a safe copy to practise on. Your project files are never edited.

For seven concepts, code finds the pattern and works out the facts on your machine, and Sarvam does the teaching. Other lessons are written by a model, so Prism checks each one first and Halo labels it as AI-written.

## Which Sarvam products or models did you use, and for what?

- Bulbul v4 Flash: Halo's voice.
- Saaras v4: hears answers that mix Hindi and English, with your function names as hints.
- GLM 5.3 on Token Factory: writes lessons, quizzes and answers to follow-up questions about your chats.
- Prism: checks AI-written lessons and answers before you see them, and judges answers given in your own words.
- Sarvam 105B: finds the topics in a chat, puts lessons into spoken Hindi, and replies in code lessons.
- Transliterate: shows spoken Hindi in Roman letters for Hinglish readers.

## Which Indian languages does it support?

Tick **Hindi**. If "Other" asks for text: Hinglish.

## Links

- Demo video: _add after recording_
- Public repo: https://github.com/Ujjwal160107/halo
- Live link: https://ujjwal160107.github.io/halo/
- Social media posts: _add after posting_

## Login details or steps to try it

No login. Open the live link, turn your sound on and pick "Debouncing". That is Halo's real sidebar playing a recorded lesson, so it needs no install or key.

To use Halo on your own chats:

1. Download the .vsix from https://github.com/Ujjwal160107/halo/releases. In VS Code, open Extensions, then the "…" menu, and choose Install from VSIX.
2. Run "Halo: Add Sarvam API Key" from the command palette.
3. Open a project where you use Claude Code or Codex, click the Halo icon and connect your agent.
4. Pick a topic from your chat.

## Have you submitted the TTS feedback form?

Answer truthfully. The form is https://tally.so/r/jex4QY.

## Anything else you want the judges to know?

Halo teaches from your own work, so the best way to judge it is with a chat of your own. Models write better English than Hindi about code, so Halo writes and checks each chat lesson in English first, then says it in everyday Hindi. AI-written lessons can still be wrong, which is why they are labelled. We tested mostly on Linux. On Windows you can type questions but not speak them.
