# Halo Ralph progress

Read the most recent entries before starting a story. Record reusable findings, test outcomes and remaining work here through the parent agent.

## HALO-301 · 2026-12-26T13:10:26.450Z

HALO-301 added a deterministic last-item simulator and ordered event assertions. All 3 targeted Vitest tests passed for overselling, one buyer and empty stock. Schedule all reads before writes to reproduce the race without timers. Compare confirmations with initial stock because both stale writes leave zero stock, masking the oversale.

Review: The staged diff meets every HALO-301 criterion; no changes needed. The simulator in src/core is deterministic. The default run shows both buyers reading stock 1 before either write, then two writes and two confirmations for one item. Tests assert the full event sequence for overselling, a single buyer and initially empty stock. No timers, network, database or UI changes. The 3 tests in test/last-item.test.ts pass and tsc --noEmit is clean; the full test suite and build were not run.

npm run check passed.

## HALO-302 · 2026-12-26

Atomic checkout checks and decrements stock in one turn. The unsafe mode still demonstrates the stale read. The simulator expects nonnegative integer stock. In-thread review passed all seven scenario tests, including reversed buyers, zero inventory and excess demand. npm run check passed with 158 tests. Panel integration remains separate.

## HALO-303 · Detect stale inventory writes

Registered a bilingual Prisma-style race lesson. Review caught unreachable fixes and reassigned keys. Added regressions and received reapproval. Nine targeted tests and npm run check (166 tests) passed. Static fix recognition intentionally accepts only the direct two-statement pattern.

## HALO-304 · Make the last-item race interactive

Added the VS Code exercise and bilingual unsafe and atomic comparison after answering. Review approved. 16 focused tests, 166 full tests, 650 browser checks, VS Code and VSIX passed. Reopening an active lesson preserves its current answer.

## HALO-305 · Verify last-item fixes by behaviour

The stock practice copy now runs against competing buyers, empty stock and enough stock. `core/exercises.ts` lists runnable exercises and `core/scenarios/` holds their fake databases. Where a copy can run, behaviour decides, so correct shapes the syntax check does not know also pass. Review caught an old practice result shown over a later fix to the original file. Fixed with two regression tests and reapproved. 191 tests, 650 browser checks and the VS Code suite passed (the VS Code suite ran before the review fixes).

Known limits: one fixed schedule and no database errors. After a restart, a copy fixed in a shape the syntax check does not know reopens solved instead of starting over. Set CHROME=/usr/bin/google-chrome-stable for the browser checks on this machine.

## HALO-306 · Detect missing database indexes

Reads the project's only `.prisma` file and reports a `findMany` or `findFirst` on one unindexed column. Review reproduced false credit when the schema was deleted or half saved, false lessons on spaced attributes and operators held in variables, and a schema missed when created with its folder. `indexState` now answers indexed, missing or unknown, and only indexed earns credit. Reapproved. 235 tests, 650 browser checks and the VS Code suite passed.

Known limits: deleting a whole folder can leave the old schema cached until the next `.prisma` change. MySQL with `relationMode = "prisma"` is treated as indexed. Worth its own story: renaming a function counts as a fix in the older concepts.

## HALO-307 · Detect missing idempotency

Reports a Stripe payment inside a certain hand-written retry when its idempotency key is missing or changes per attempt. Took all three attempts. Review reproduced bad keys accepted as fixed, safe keys reported, and retries that never resend a lost request. `payment-retry.ts` now decides whether the retry is certain from an allowlist, and `idempotency-key.ts` gives one key state used for both detection and fixes. Approved. 311 tests, 650 browser checks and the VS Code suite passed.

Known limits: a fix can be wrongly accepted when the learner rewrites the retry over a named list (`for (const ms of delays)`) or as recursion and also makes a new key per attempt. Correct keys that join a batch id with an order id, or are built inside a worker loop, are not credited yet.
