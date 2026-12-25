# Roadmap

Hackathon closes at 12 AM IST on 30 December, so **29 December is the last full day**.

## Phase 1: the learning loop (25–26 Dec)

Goal: a learner saves code, answers a question about it, sees why, and fixes a copy.

- [ ] Concept engine with four concepts
- [ ] Halo panel following `DESIGN.md`
- [ ] Editor highlights that do not give away the answer
- [ ] Sarvam client: Saaras, Sarvam 105B, Prism, Transliterate, Bulbul
- [ ] Voice and typed answers, with an offline fallback
- [ ] Sandbox copy that is re-checked on save
- [ ] Progress that survives a reload
- [ ] Unit tests, a test inside real VS Code, CI, installable VSIX
- [ ] Live check with a real Sarvam key

## Phase 2: production simulator (27 Dec)

Goal: stop predicting what would happen and show it happening.

- [ ] Run the learner's function in an isolated process against a fake database that counts and delays calls
- [ ] Two incidents: slow orders page (N+1), last item sold twice (race condition)
- [ ] Check fixes by behaviour, not only by reading the code
- [ ] Claude Code and Codex hooks, so lessons wait until the agent finishes
- [ ] Concepts: race condition, missing index, missing idempotency

## Phase 3: a mentor who knows you (28 Dec)

- [ ] Hindi, Tamil, Telugu, Bengali, Marathi, Kannada through Sarvam Translate
- [ ] Prerequisites: teach loops before N+1 if the learner needs it
- [ ] Bring a concept back days later to check it stuck
- [ ] Streaming speech so Halo starts talking sooner
- [ ] Ask five learners to try it, and fix what confuses them

## Phase 4: ship (29 Dec)

- [ ] GitHub release with VSIX, tested in VS Code and Cursor
- [ ] Two-minute demo video with a real learner
- [ ] Final submission, before the evening

## Cut first if time runs out

Streaming speech, then extra languages beyond Hindi, then the second incident. Never cut learner testing.
