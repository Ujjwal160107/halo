# Roadmap

Hackathon closes at 12 AM IST on 30 December, so **29 December is the last full day**.

## Phase 1: the learning loop (25–26 Dec)

Goal: a learner saves code, answers a question about it, sees why, and fixes a copy.

- [x] Concept engine with four concepts
- [x] Halo panel following `DESIGN.md`
- [x] Editor highlights that do not give away the answer
- [x] Sarvam client: Saaras, Sarvam 105B, Prism, Transliterate, Bulbul
- [x] Voice and typed answers, with an offline fallback
- [x] Sandbox copy that is re-checked on save
- [x] Progress that survives a reload
- [x] Unit tests, a test inside real VS Code, CI, installable VSIX
- [x] Live check with a real Sarvam key

## Phase 2: teach from what the agent just did (26 Dec)

- [x] Claude Code hooks, so lessons wait until Claude finishes
- [x] Lessons on any concept, written from Claude's message and code
- [x] Every written lesson checked against the code by Prism
- [ ] Codex and Cursor connections

## Phase 3: production simulator (27 Dec)

Goal: stop predicting what would happen and show it happening.

- [ ] Run the learner's function in an isolated process against a fake database that counts and delays calls
- [ ] Two incidents: slow orders page (N+1), last item sold twice (race condition)
- [ ] Check fixes by behaviour, not only by reading the code
- [ ] Concepts: race condition, missing index, missing idempotency

## Phase 4: a mentor who knows you (28 Dec)

- [ ] Hindi, Tamil, Telugu, Bengali, Marathi, Kannada through Sarvam Translate
- [ ] Prerequisites: teach loops before N+1 if the learner needs it
- [ ] Bring a concept back days later to check it stuck
- [ ] Streaming speech so Halo starts talking sooner
- [ ] Ask five learners to try it, and fix what confuses them

## Phase 5: ship (29 Dec)

- [ ] GitHub release with VSIX, tested in VS Code and Cursor
- [ ] Two-minute demo video with a real learner
- [ ] Final submission, before the evening

## Cut first if time runs out

Streaming speech, then extra languages beyond Hindi, then the second incident. Never cut learner testing.
