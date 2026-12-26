# Ralph for Halo

This repository uses a small Ralph-style runner for Phase 3 backend stories. The ordered backlog is in [prd.json](prd.json). Each attempt starts a fresh T3 Codex thread, runs Halo's type checks, unit tests and build, then starts a fresh Claude review thread. A successful story gets one local commit with its tests, completion flag and [progress entry](progress.md).

## Start

Use a trusted checkout with dependencies installed, Git author configured, and the T3 server running with Halo registered. The scripts target Linux and macOS. Confirm Codex uses ChatGPT sign-in and Claude uses your subscription in T3. The shell key check cannot verify the server's billing settings. Runs consume provider allowances.

```bash
npm run ralph                  # preview only
npm run ralph -- --run 1       # one story
npm run ralph -- --run 2       # up to two unfinished stories
```

Start on clean main or ralph/phase-3. Starting from main creates ralph/phase-3 locally. If the branch already exists, switch to it first. Keep this checkout exclusive while running. The runner waits for each T3 thread. Approvals may require attention. It never schedules itself, pushes or merges.

Default models are gpt-6.3-astra and claude-sonnet-5-6. Set RALPH_BUILDER and RALPH_REVIEWER to other model IDs available for their respective providers if needed. Run at most five stories per invocation, with up to three implementation attempts and three reviews per story. No automatic provider fallback.

## Stop and recover

Ctrl+C stops the local runner. Check T3 for any still-running thread and stop it before editing or restarting. A provider error, unanswered question, blocked result, unexpected edit or exhausted retry budget stops the run. Inspect git status and git diff --cached. Preserve any useful edits before restoring a clean checkout. If interrupted, remove an abandoned lock with `rmdir "$(git rev-parse --git-path halo-ralph.lock)"` only after confirming nothing is running.

The runner checks tracked and untracked changes before committing. It is not a sandbox. Ignored files and external actions remain subject to T3 permissions. Only run with trusted code and review the resulting commits. Current stories permit TypeScript changes under src/core and test only. Browser, live API and VS Code integration tests remain separate release checks.
