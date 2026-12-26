# Ralph in the current conversation

Ask in the active T3 conversation, for example `Run Ralph here for the next two stories`. The parent agent coordinates native subagents inside that conversation. Use `npm run ralph` for a read-only status summary. Terminal execution is disabled because it opened separate T3 threads.

## Procedure for the parent agent

1. Read [the ordered backlog](prd.json), [progress](progress.md) and the current Git diff. Use the current checkout. Preserve unrelated work. If there are no pending stories, report completion and stop.
2. For each requested story (default one, maximum five), give one fresh native implementation subagent the story, its criteria, relevant project rules and previous feedback. Use the current provider and this conversation only. No separate T3 threads, cross-provider tasks, recursive delegation or external actions.
3. Wait for the writer to finish. Run targeted tests and `npm run check`. Give a fresh read-only native reviewer the criteria and changes. If the story was interrupted with existing changes, inspect and verify those before assigning more implementation.
4. Fix specific failures, then rerun verification. Stop after three attempts per story, on missing access or on an unresolved blocker. Leave incomplete stories pending and report what remains.
5. Only after checks and review pass, mark the story complete, append findings and evidence to progress, and commit only that story locally on the Ralph branch. Report results here before the next story. No automatic push or merge.

The loop runs while the conversation is active. Stopping the conversation can leave partial work. Resume from the Git diff and progress file. This procedure uses the current agent provider for both roles.
