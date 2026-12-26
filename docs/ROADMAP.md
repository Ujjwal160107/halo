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
- [x] Sidebar discovery for local Codex and connected Claude chats, including prompts before a response
- [x] Live sidebar refresh, integrated terminal matching, Codex turn hooks and opt-in Sarvam discovery
- [x] Selected topic explanations with Sarvam 105B and Prism
- [x] Simulate the Chai Store orders fix at 10 and 100 orders and check the returned data
- [x] [Checkpoint 2 answers and recording](checkpoints/checkpoint-2.md)
- [ ] Submit through the Checkpoint 2 form linked in Discord by 11:59 PM on December 26

## Phase 3: production simulator (27 Dec)

Goal: extend the first orders simulator to show latency and concurrency.

- [x] Compare estimated serial database wait before and after a fix at 10, 100 and 1,000 items (10 ms per query)
- [ ] Evaluate Cursor chat support
- [ ] Two incidents: slow orders page (N+1), last item sold twice (race condition)
- [ ] Extend behaviour checks beyond the orders example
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
