# Checking Halo's grading

We compared two versions on scripted answers across seven lessons in English, Hindi and Hinglish. These are live Sarvam runs on built-in examples. We wrote the expected grades ourselves. The results tell us about these examples, not how much a learner remembers.

| Answers | Exact grade | Correct and incorrect swapped | Ungraded | Other mismatch |
|---|---:|---:|---:|---:|
| Development, before | 85 | 1 | 16 | 3 |
| Development, after | 94 | 0 | 2 | 9 |
| Held back, before | 17 | 0 | 3 | 1 |
| Held back, after | 17 | 0 | 1 | 3 |

On the 21 held-back answers, exact agreement stayed the same. The new grader sometimes gave partial credit to correct answers. Review SQL and index questions especially closely. One generated explanation confused scanning every row with returning every row.

These figures describe the last complete comparisons. A later run hit service errors. After the comparison we clarified the index facts and the instructions for follow-up answers and rechecked those cases individually. The full table has not been rerun since those edits.

## Answers graded without Sarvam

Halo grades a bare count itself. Each lesson owns its units, so for "how many seconds" both `20 seconds` and `20,000 ms` are right. An answer that names two different numbers, such as `101, so 100`, goes to Sarvam. Without a key it stays ungraded.

## Live recheck of SQL and index answers

After the table above we reworded the SQL and index facts to say which outcomes mean the same thing. On 27 December we reran every SQL and index answer, including the held-back ones.

| Lesson | Answers | Exact grade | Correct and incorrect swapped | Ungraded | Other mismatch |
|---|---:|---:|---:|---:|---:|
| SQL injection | 18 | 13 | 0 | 0 | 5 |
| Missing index | 18 | 15 | 0 | 1 | 2 |

All four correct SQL answers got only partial credit. The explanation Halo compares answers with never said what the database does, so it now says that every row matches. We then rechecked six SQL answers: one of the four correct ones got full credit and three were still partial. One of the two wrong ones was graded wrong and the other partial.

We then changed the grading instructions, which every lesson shares. Extra detail and fixes are now optional, and partial credit means the outcome itself is missing. One live run of each answer gave:

| Answers | Exact grade | Correct and incorrect swapped | Ungraded | Other mismatch |
|---|---:|---:|---:|---:|
| SQL injection, seen before | 9 of 10 | 0 | 1 | 0 |
| SQL injection, new wording | 8 of 8 | 0 | 0 | 0 |
| The other six lessons | 15 of 16 | 0 | 1 | 0 |

All eight correct SQL answers got full credit. Several were close to the confidence limit of 0.35, so a different run may leave some ungraded. When that happens Halo shows its explanation and asks the learner to compare. This run checked grades only, not the replies.

## False alarms on published code

We ran all seven detectors over 22,259 JavaScript and TypeScript files: Halo's own `src` and `scripts`, its npm packages, npm, node-gyp, and the Heroku CLI with its packages. Repeated copies of the same code count once. One person's judgement sorted the findings.

| Files | Rule | Findings | Real | Debatable | False |
|---|---|---:|---:|---:|---:|
| 6,231 reviewed | Before | 233 | 4 | 23 | 206 |
| The same files | After | 8 | 2 | 3 | 3 |
| 16,028 more | Before | 279 | not sorted | | |
| The same files | After | 13 | 1 | 0 | 12 |

Every finding was a swallowed error. It now needs awaited work or a file write that is really lost, not a fallback, a file check or cleanup. It misses some real cases: two of the four real ones above are no longer reported. Both sets shaped the rule, so neither is an independent test. We later widened the rule to cover all awaited work and did not repeat the full run. On 4,351 of the files, the old and new rules gave the same single finding.

Libraries use empty catches on purpose far more than app code does, and 15 of the 21 remaining findings are still false. Halo's own code gave no findings at all. The other six detectors found nothing here.

From reading the code, we also stopped three wrong lessons:

- Writes in a loop are no longer called N+1 loads.
- A table name, a column name or a list of placeholders is no longer called SQL injection, because a parameter cannot replace it. An unsafe `ORDER BY` is therefore missed.
- A request loop with a deliberate pause is no longer called slow.

## False alarms on real apps

We then ran the detectors over 1,302 files from five private apps, which is closer to what Halo will meet. One person sorted the findings.

| Rule | Findings | Real | Debatable | False |
|---|---:|---:|---:|---:|
| Before | 17 | 7 | 5 | 5 |
| After | 14 | 8 | 4 | 2 |

Halo now stays quiet about a loop over a list named in capitals and about SQL built from text written in the same file. A name in capitals is taken on trust. It also stays quiet about a value inside double quotes in SQL, because the lesson's example does nothing there. That is a missed problem in some databases.

Staying quiet only stops a new lesson. When a learner is fixing a problem, renaming the list, adding a pause or removing `await` does not count as a fix.

**Two of 14 is 14%, under the target of 1 in 5, but this is not proof.** The rules were tuned on these same apps, the sample is small, and counting the debatable findings as false makes it 6 of 14. Only the N+1, swallowed error and SQL injection detectors found anything, so the other four are still unjudged on real apps.

## Reproduce the check

Set SARVAM_API_KEY in your environment. Each run spends credits. The script uses synthetic examples from the repository. It makes up to 300 requests per run by default. Set CALL_LIMIT to reduce the cap.

- Run `npm run evaluate` for 105 graded cases and six follow-ups.
- Run `npm run evaluate -- --held-out` for the separate set of 21 answers.
- Run `CONCEPT=missing-index npm run evaluate` for a focused check.

Read each explanation against the code in [the examples](../../src/core/recall-samples.ts). An exact grade can still come with a wrong explanation. The script reports mismatches and exits with an error on reversed grades, service notices or an exhausted call budget.
