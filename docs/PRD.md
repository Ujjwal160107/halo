# Halo: product requirements

Status: Phase 2 · Checkpoint 2 · Owner: Doublepacketmaggi · Hackathon ends 30 Dec 2026, 12 AM IST

## 1. The problem

AI coding agents let a beginner ship a feature before they can explain it. The code works
with ten rows, so nothing prompts them to ask why it will not work with ten thousand.
Explanations exist, but they are in English, away from the code, and arrive as a wall of text.

## 2. The product in one line

Halo sits beside your coding agent, notices a concept worth learning in the code it just wrote,
asks you to **predict** what happens, explains it in Hinglish on your own lines, and lets you
**prove** you got it by fixing a safe copy.

## 3. Who it is for

| | Who | What they need |
|---|---|---|
| **Primary** | A student in India who builds with Claude Code, Codex or Cursor and thinks in Hindi | To understand and defend their own project |
| Secondary | A junior developer reviewing code an agent wrote | To spot the risky line before merging it |
| Not for now | Senior engineers, teams, classrooms | Different product: dashboards, policy, admin |

## 4. Principles

1. **Predict, then explain.** Halo never gives the answer first. Hints in the editor stay hidden until the learner has tried.
2. **Your code is the syllabus.** Every lesson points at real lines in the open project.
3. **Facts come from code, words come from the model.** Line numbers, counts and pass/fail are computed. The LLM only explains them.
4. **Never interrupt.** Halo queues lessons quietly. No pop-ups while an agent is working.
5. **Never touch the project.** Practice happens in a copy.
6. **Useful without a key.** Built-in lessons work offline. Sarvam adds voice, grading and conversation.

## 5. How it differs

Tools that explain or quiz you on AI-generated code already exist, including Vibe Check, Vybe Tutor
and Code Sensei. Halo does not claim to be the first. It competes on the combination of:
predicting before explaining, spoken Hinglish, visuals computed from your own code, and a fix that is checked.

## 6. The core loop

```
agent saves a file
   -> Halo finds a concept (local analysis, nothing leaves the machine)
   -> status bar: "Halo: 1 lesson"
   -> learner opens Halo, hears a question about their own function
   -> learner answers by voice or typing
   -> Halo grades it, explains it, and draws what the code really does
   -> learner fixes a safe copy; Halo re-checks it on save
   -> the concept moves from "met" to "understood" to "practised"
```

## 7. Requirements

### Phase 1: the learning loop

| ID | Requirement | Accepted when |
|---|---|---|
| F1 | Detect concepts in changed JS/TS files, whoever changed them | An external write to a watched file creates a lesson |
| F2 | Four concepts: N+1 query, sequential requests, SQL injection, swallowed error | Each has positive and negative tests |
| F3 | Ask a prediction question using names from the learner's code | The question contains the real loop variable or function |
| F4 | Accept typed answers | Enter submits and the turn appears |
| F5 | Accept spoken answers through Saaras, up to 28 seconds | Transcript appears as the learner's turn |
| F6 | Grade with code when the answer is a number, otherwise with Prism | 101 is correct for 1 + 100 without a network call |
| F7 | Explain with Sarvam 105B, grounded in computed facts | Prompt includes facts and verdict; model is told not to change them |
| F8 | Speak replies with Bulbul, and stop when the learner starts talking | Starting the mic stops playback |
| F9 | Show the cost visually and let the learner scale it | 10 / 100 / 1,000 changes the total live |
| F10 | Open a safe copy, re-check on every save | 101 becomes 2; deleting the lookup does not count as a fix |
| F11 | Remember progress across projects | Status survives a reload; no code is stored |
| F12 | Work with no API key | F1–F4, F6 (numbers), F9–F11 work offline |
| F14 | Teach from a finished Claude Code turn, once the learner connects it | A real session leads to a lesson on a line Claude wrote |
| F15 | Never show a written lesson that fails its check | Wrong lessons are dropped in tests |
| F13 | Keep the API key in VS Code SecretStorage | Key never appears in settings, logs or the webview |

### Phase 2 · December 26

| ID | Requirement | Acceptance check |
|---|---|---|
| F16 | Offer topics before the agent produces code | Opening a trusted project’s sidebar surfaces a saved Codex prompt or connected Claude conversation. A recency fallback is labelled and switchable. |
| F17 | Explain a selected topic without uploading the transcript | Use local labels by default. With explicit workspace consent, discover additional terms from up to 1,200 filtered characters of the selected chat. Show the explanation after Prism accepts it. Mark examples as hypothetical in the prompt. |
| F18 | Validate one real practice fix | For the bundled orders exercise, the saved copy must return correctly ordered rows and customer names with two calls on both 10 and 100 orders. Reject empty results. |
| F19 | Demonstrate a working Sarvam product | Capture a 15-second Bulbul demonstration and document the product, learner experience and API connection. |

Chat exploration is separate from graded code lessons. The learner picks a concept and receives a short explanation and prediction question. Opening the panel alone spends no credits.

### Later phases

| Phase | Adds |
|---|---|
| 3 | Extend simulation to timing and concurrent purchases, explore Cursor integration |
| 4 | Hindi, and a question days later to check a concept stuck |
| 5 | Release, demo video, submission |

See [ROADMAP.md](ROADMAP.md).

## 8. Not doing

Accounts, cloud sync, XP, streaks, leaderboards, code generation, automatic fixes, classroom features.
Halo deliberately does not fix the learner's code: the agent already does that.

## 9. Privacy

- Analysis is local. Nothing is sent until the learner has added a key and answers, asks, listens, or connects Claude Code. Once connected, Claude's closing message and the code it changed are sent when it finishes.
- Then Halo sends the one function being discussed, with likely secrets removed, plus the learner's words or recording.
- Recordings are held in memory and never written to disk.

## 10. How we will know it works

| Measure | Target by 29 Dec |
|---|---|
| Real learners who complete a lesson | 5 |
| Can explain N+1 in their own words a day later | 4 of 5 |
| Lesson ready after a file is saved | under 2 seconds |
| Spoken reply starts after the learner stops talking | under 4 seconds |
| False alarms on a real project the team knows | fewer than 1 in 5 lessons |

## 11. Risks

| Risk | Response |
|---|---|
| The lesson is wrong, which teaches something false | Detection is conservative, facts are computed, concept text is hand-written |
| Voice feels slow | Non-reasoning model, short replies, text shown before audio |
| Judges have seen "AI tutor" before | Lead the demo with 101 queries becoming 2, spoken in Hinglish |
| Hinglish sounds unnatural | A native speaker reviews every built-in line |
