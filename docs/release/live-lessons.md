# Lessons written live

With a Sarvam key, Halo writes the question and the explanation for each of its seven known problems from the learner's own code. It also writes the reply to every answer, and a hint when a saved fix does not pass. Without a key, or when anything goes wrong, the built-in words are used.

Code still finds the problem, works out the facts and numbers, draws the picture, grades plain numbers and checks the fix.

```
problem found ──▶ draft ──▶ rules in code ──▶ Prism check ──▶ saved, shown
                    ▲              │                │
                    └── once more ─┴── refused ─────┘
                                   │
                    refused twice, failed or 4 s gone ──▶ built-in words
```

## The second round: scenes, Roman text and hints

Live runs on 27 December. They used 40 requests, which was the whole budget. The AI agent that built this read every accepted text. No person has.

### Questions set a scene

The question used to be our template with a function name in it. Now it starts from a moment in the learner's app and asks for the same outcome:

- English: "Two buyers reach for the last item at the same moment. Both calls read stock 1 before either of them writes. In buyLastItem, how many writes can succeed?"
- Hindi: "कोई app में recent orders की list खोलता है, जहाँ 100 orders दिखते हैं। getRecentOrders से यह list आने पर कितनी queries चलेंगी?"
- Hinglish: "Ek customer ne apna order place kiya, par bahar ka payment gateway card decline kar deta hai. chargeCustomer chalane wale ko kya message milega?"

| | Result |
|---|---|
| Problems with an accepted lesson | 7 of 7, one language each |
| Accepted but wrong | 0 of 7 |
| Needed a second draft with the final instructions | 1 of 4 |
| Time to a lesson, English and Hindi | 0.5 s, or 0.8 s with a second draft |
| Time to a lesson, Hinglish | 0.5 to 0.6 s. It was 1.4 to 1.7 s |

Three of the seven (Hindi orders, Hinglish payments, Hinglish search) were written just before the last small change to the instructions. Four were written after it. That change was made because four other lessons in that run were refused twice: one rule was too strict, and three of the drafts asked the same question twice.

Seven lessons is a small sample. The first round had 3 wrong in 19, so expect some wrong ones. Two accepted texts are true but clumsy: the Hinglish question above asks which "message" the caller gets when there is none, and one index explanation ends awkwardly.

### Roman text for Hinglish

For lessons the model now writes the Roman text next to the Devanagari, in the same reply. Code checks that both have the same numbers, code names, quoted input and number of "nahi", and about as many words. If not, Transliterate is used as before. All 8 Hinglish drafts passed this check, so Transliterate was never called. Words such as "kitni" and "chalengi" are spelled right. Code does not check the spelling of Hindi words.

For replies the voice comes first. Halo asks for the voice as soon as the words are final, and only then asks the model for the Roman text, so writing it cannot delay the voice. **This was not tested live**, because the budget ran out. Tests cover the order and the fallback.

### Hints about a fix

When the learner saves the practice copy and it does not pass, the built-in message appears at once. A hint takes its place if a good one arrives within 3 seconds for that same save. Code decides the result, and the hint never changes it.

**No hint has passed the full check live yet.** Two were tried in full, one Hinglish and one Hindi. Prism refused both, so the learner would have seen the built-in message. All seven drafts, tests included, described the edit correctly, for example this refused one:

> "तुमने email के आगे trim लगा दिया है, लेकिन वह अभी भी SQL text के अंदर ही जुड़ रहा है।…"

One reason was fair: a draft gave the fix away. The facts we sent said how to fix the problem. Facts that name the fix are now left out and the instructions are stricter, but that version has not been run live. Until it is, expect the built-in message most of the time. A tried hint took 0.4 s for each draft and its check.

A hint is refused by code if it says the fix works, contains new code or a name that is not in the learner's function, is longer than two sentences, names a line, or uses an unknown number. It is never written for unfinished, passing or unchanged code, or while the panel is closed. Saving the same code again does not pay again. Lessons about an agent's work have no practice copy, so they have no hints. The missing index lesson has none either, because its fix belongs in the schema.

## The first round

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

**The version after this round had only a small live test.** Its instructions wrote four accepted lessons, all true. A fifth, about an index, was wrong and led to the index rule. The new draft for that lesson reads true and passes the rules, but the budget ran out before Prism could check it. Replies were not run again after the last small changes to their instructions.

## The rules in code

A draft is refused if it:

- uses a number that is not in the facts, the question or the code
- drops an amount the question needs, such as 100 orders, or the input the picture shows
- gives the answer or the name of the concept away in the question
- asks two questions, or leaves the number out of the explanation
- asks "why", or something that yes or no can answer
- asks for another unit, or changes a small count, such as three buyers instead of two
- uses words that hint at the answer. Each problem has its own list
- names code that is not in the function
- names a line number
- is in the wrong script, says आप, or has a piece of an English sentence inside Hindi

Two replies were refused for agreeing with "they all run together", which is the mistake they should have corrected. They scored about 0.7, and the limit is 0.8. One good reply was refused at 0.71 too. A second try replaced it.

## When it writes, and what it costs

- Only the lesson about to be shown, plus the next one after an answer. Nothing is written while the panel is closed or the agent is working.
- A lesson takes 2 requests. A refused draft adds 1 or 2. Hinglish adds 1 for each text whose Roman version does not match.
- A reply takes 1 or 2 more requests than before, or 4 when the first is refused. If the Roman text of a Hinglish reply does not match, that adds 1.
- A hint takes 2 requests, or up to 4 when the first is refused, for each save that does not pass. It sends the function before and after the edit, with likely secrets removed.
- Accepted lessons are saved in the workspace, up to 60, with a fingerprint of the code. They are written again only when that code changes.
- Lessons about an agent's work that are still waiting are saved too, up to 20. These include about 30 lines of the code, kept on this computer.

## What happens to a question on screen

It never changes in the same language. The two exceptions are a move from "Looking at the code" to the question, and an edit that changes the facts, such as a second query in the loop. The built-in question for the new code then takes over, because the old answer would be wrong.

After any other edit to the function, the question stays and the explanation comes from the built-in words. A change of language shows a saved lesson in that language, or the built-in one.

## Known limits

- No rule in code can tell whether a scene is true. Only Prism checks that.
- Transliterate still makes spelling mistakes, such as "ketiya" for "kitni". It is used for topics, lessons about an agent's work, and as the fallback. The spoken version is right.
- Hinglish and Hindi are plain but not always how a person would put it.
- "Written by AI. It can be wrong." appears under a live question and a live hint. A live reply under a built-in question has no label.
- The check of a fix accepts some edits that fix nothing, such as a catch block with only a comment in it. The learner then sees "Done!" and no hint. This is older than live lessons.
- Follow-up answers are written live, as before, and are not checked.
- Halo's samples are short. Real functions are longer and were not tested.

## Repeat it

Each run spends credits. The script counts requests in `out/live-teaching-requests.txt` and stops at 40 in total. Delete that file to start again. `replay` is free: it runs the current rules over every saved lesson draft.

```bash
npm run build
node --env-file=.env dist/live-check.js lessons n-plus-one:hindi:chai swallowed-error:english:sample
node --env-file=.env dist/live-check.js replies 0 1 2
node --env-file=.env dist/live-check.js hints 0 1 2
node dist/live-check.js replay
```
