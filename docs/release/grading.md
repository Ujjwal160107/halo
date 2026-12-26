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

## Reproduce the check

Set SARVAM_API_KEY in your environment. Each run spends credits. The script uses synthetic examples from the repository. It makes up to 300 requests per run by default. Set CALL_LIMIT to reduce the cap.

- Run `npm run evaluate` for 105 graded cases and six follow-ups.
- Run `npm run evaluate -- --held-out` for the separate set of 21 answers.
- Run `CONCEPT=missing-index npm run evaluate` for a focused check.

Read each explanation against the code in [the examples](../../src/core/recall-samples.ts). An exact grade can still come with a wrong explanation. The script reports mismatches and exits with an error on reversed grades, service notices or an exhausted call budget.
