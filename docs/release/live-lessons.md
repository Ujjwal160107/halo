# Lessons written live

With a Sarvam key, Halo writes the question and the explanation for each of its seven known problems from the learner's own code. It also writes the reply to every answer. Without a key, or when anything goes wrong, the built-in words are used.

Code still finds the problem, works out the facts and numbers, draws the picture, grades plain numbers and checks the fix.

```
problem found ──▶ draft ──▶ rules in code ──▶ Prism check ──▶ saved, shown
                    ▲              │                │
                    └── once more ─┴── refused ─────┘
                                   │
                    refused twice, failed or 4 s gone ──▶ built-in words
```

## What we measured

Live runs on 27 December, only on the Chai Store example and Halo's own recall samples. They used 80 requests, which was the whole budget. The AI agent that built this read every accepted lesson against its code. No person has reviewed them yet.

| | Result |
|---|---|
| Time to a lesson, English and Hindi | 0.3 to 1.1 s |
| Time to a lesson, Hinglish | 1.4 to 1.7 s, because of the change to Roman letters |
| Lessons accepted | 19 of 20 |
| **Accepted but wrong** | **3 of 19** |
| Accepted with a muddled reason | 1 of 19 |
| Written replies shown | 4 of 5, none wrong |
| Answer to reply on screen | 0.6 to 1.5 s |
| Answer to audio ready | 2.0 to 2.9 s |

The answer times start from text. A spoken answer also has to be transcribed, which we did not time in this run.

The first model we tried, GLM 5.3, took 11 seconds for a draft and once passed 20 seconds. Sarvam 105B takes about 0.3 seconds. It is enough here because it is given the facts and does not have to work them out.

## The wrong lessons, and what changed

Prism approved all three with over 0.9 confidence, so its check alone is not enough.

- **Two index lessons** said to add the index after the migration. It is the other way round. Code now says how to add an index, word for word. A draft that tries is refused.
- **One lesson** pointed at "line 5", which was the wrong line. A draft or a reply with a line number is now refused.
- **One muddled lesson** blamed the wrong call for a race. The instructions now ask for the reason in the facts and nothing more. No rule in code catches this kind of mistake.

We ran the saved drafts through the final rules again. All three wrong ones are refused.

**The final version has only a small live test.** Its instructions wrote four accepted lessons, all true. A fifth, about an index, was wrong and led to the index rule. The new draft for that lesson reads true and passes the rules, but the budget ran out before Prism could check it. Replies were not run again after the last small changes to their instructions.

## The rules in code

A draft is refused if it:

- uses a number that is not in the facts, the question or the code
- drops an amount the question needs, such as 100 orders, or the input the picture shows
- gives the answer or the name of the concept away in the question
- asks two questions, or leaves the number out of the explanation
- names a line number
- is in the wrong script, or says आप

Two replies were refused for agreeing with "they all run together", which is the mistake they should have corrected. They scored about 0.7, and the limit is 0.8. One good reply was refused at 0.71 too. A second try replaced it.

## When it writes, and what it costs

- Only the lesson about to be shown, plus the next one after an answer. Nothing is written while the panel is closed or the agent is working.
- An English or Hindi lesson takes 2 requests, or 4 when the first draft is refused. Hinglish adds 2.
- A reply takes 1 or 2 more requests than before, or 4 when the first is refused.
- Accepted lessons are saved in the workspace, up to 60, with a fingerprint of the code. They are written again only when that code changes.
- Lessons about an agent's work that are still waiting are saved too, up to 20. These include about 30 lines of the code, kept on this computer.

## What happens to a question on screen

It never changes in the same language. The two exceptions are a move from "Looking at the code" to the question, and an edit that changes the facts, such as a second query in the loop. The built-in question for the new code then takes over, because the old answer would be wrong.

After any other edit to the function, the question stays and the explanation comes from the built-in words. A change of language shows a saved lesson in that language, or the built-in one.

## Known limits

- The change to Roman letters makes spelling mistakes, such as "ketiya" for "kitni". The spoken version is right.
- Hinglish and Hindi are plain but not always how a person would put it.
- The label "Written by AI" still appears only on lessons about an agent's work.
- Follow-up answers are written live, as before, and are not checked.
- Halo's samples are short. Real functions are longer and were not tested.

## Repeat it

Each run spends credits. The script counts requests in `out/live-check-requests.txt` and stops at 80 in total. Delete that file to start again.

```bash
npm run build
node --env-file=.env dist/live-check.js lessons n-plus-one:hindi:chai swallowed-error:english:sample
node --env-file=.env dist/live-check.js replies 0 1 2
```
