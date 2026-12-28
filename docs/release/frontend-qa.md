# Sidebar release QA

27 December 2026 · macOS · local branch `frontend/release-qa` based on `d3df10a`

[Language review #18](https://github.com/Ujjwal160107/halo/issues/18) and [release sweep #19](https://github.com/Ujjwal160107/halo/issues/19) used synthetic chats, code and answers. No new release blocker surfaced in the tested flows. A fluent reader still needs to review the copy. The [screen reader check #13](https://github.com/Ujjwal160107/halo/issues/13) also needs audible confirmation.

## Local build and browser results

- `npm run check` passed type checking, 651 tests and the build. Three Linux recorder tests were skipped on macOS.
- `npm run test:webview` passed **1,773 checks** in Chrome. The main scenarios ran at 240, 320 and 460 px in light, dark and high contrast. Additional coverage included 260 px, high contrast light, 400 and 500 px tall panels, keyboard navigation, focus after redraws and reduced motion.
- English, Hinglish and Hindi each covered welcome, privacy, empty and restricted folders, chat switching, topic selection, loading, answers, retries, typed input, simulated voice, recall and practice. Voice used a generated level meter and test tone. Live microphone input and Sarvam calls remain untested.
- Each language covered seven questions and replies plus failed and successful fixes for the six lessons with practice. That makes 78 states, checked at 260 px in dark and 320 px in light. The lessons cover N+1 queries, sequential requests, race conditions, SQL injection, swallowed errors, missing idempotency and missing indexes. The index lesson has no sandbox.
- No question showed the reply, diagram or practice hint early. Switching languages preserved the draft, learner answer and keyboard focus. Devanagari loaded from the bundled Anek font.

### Fixes verified

The narrow answer field cut off prompts beside the mic. Smaller gaps and padding kept the controls full size. All 24 combinations of answer or follow-up, three languages and four widths (240, 260, 300 and 320 px) now fit. The layout test measures the placeholder itself.

The loading message now explains that Dynamic Topics can send excerpts to Sarvam. The disclosure includes the 3,000-character limit per request (1,200 when these screenshots were taken) and credit use. Localized controls, line references and singular/plural checkout results keep code identifiers intact.

The preview used to reuse an English orders reply across concepts. Run `node scripts/preview.mjs`, select a `concept:` question and use the **sidebar** language menu during the lesson. The preview now uses the built-in questions, grading and feedback. Select `failed fix` or `fixed` to compare outcomes.

### Synthetic browser screenshots

| Flow | Examples |
| --- | --- |
| Onboarding and consent | [Hinglish welcome](../screenshots/qa-welcome.png) · [Hindi disclosure](../screenshots/qa-privacy.png) |
| Chat topics | [Hindi at 260 px](../screenshots/qa-topic-list.png) · [English loading](../screenshots/qa-loading.png) · [Hinglish retry in high contrast](../screenshots/qa-retry.png) |
| Before answering | [English at 240 px](../screenshots/qa-english-dock.png) · [Hindi at 260 px](../screenshots/qa-dock.png) · [Simulated voice](../screenshots/qa-voice.png) |
| Feedback and practice | [Failed fix in Hindi](../screenshots/qa-hindi-fix.png) · [Last item in Hinglish](../screenshots/qa-race.png) · [101 queries down to 2](../screenshots/qa-orders.png) |
| Recall | [Hindi in high contrast light](../screenshots/qa-recall.png) |

## VS Code results

`npm run test:vscode` passed in an isolated VS Code 1.151.1 profile. The suite exercised synthetic chat selection, file and schema changes, both example simulations and sandbox saves. The original project file stayed unchanged.

| Example | Rejected attempt | Accepted attempt |
| --- | --- | --- |
| Chai Store orders | Two queries returning empty rows | Matching results for 10 and 100 orders, with no repeated query |
| Last item | Confirming an order even when the update failed | Checking the update count so the last item sells only once |

The extension exposed each diagram only after the answer. The editor marks the relevant location immediately by design. [Session tests](../../test/session.test.ts) verified the explanatory notes arrive after the answer. These checks used extension state and tests. A manual visual comparison in VS Code remains open.

A separate development profile with persistent storage verified **Reload Window**. Hinglish → Hindi before answering and Hindi → English after answering kept `101` and translated the reply. Both lessons retained `understood` and English stayed selected after reload. Independent test-runner launches used transient storage, so the reload check used a single development profile.

One extension-host warning during reload reported a webview without a content security policy. [The panel template](../../src/extension/panel.ts) includes a CSP meta tag and a script nonce. The host owner should check the restored panel before drawing a conclusion.

## Copy for host and lesson owners

These suggestions are outside the sidebar changes. Preserve function names, product names, command identifiers and consent details.

| Source | Finding and suggested wording |
| --- | --- |
| [Swallowed error](../../src/core/concepts/swallowed-error.ts) | The Hinglish goal and note are English. Try “Caller ko error dikhe” and “Error yahin chhup jaata hai”. Replace the Hindi goal with “Caller को error दिखे।” |
| [SQL injection](../../src/core/concepts/sql-injection.ts) | For the Hinglish parameter goal use “Value ko parameter ki tarah bhejo.” |
| [Sequential requests](../../src/core/concepts/sequential-requests.ts) | The Hinglish count and goal use English. Try “ek ke baad ek wait” and “Sab requests ka ek saath wait karo.” |
| [N+1](../../src/core/concepts/n-plus-one.ts) | For Hinglish editor notes try “Ek baar chalta hai” and “Har ${item} ke liye chalta hai”. |
| [Agent notices](../../src/app/phrases.ts) | `notRead` names Claude even when the agent may be Codex. Use “I couldn't read the agent's changes. Built-in lessons still work.” and equivalent translations. |
| [Key and Dynamic Topics prompts](../../src/extension/key-prompt.ts) and [connection dialogs](../../src/extension/extension.ts) | Native prompts remain English. For key entry try “Apni Sarvam key yahan paste karo.” and “अपनी Sarvam key यहाँ पेस्ट करो।” Translate the consent details alongside the actions. |

## Screen reader follow-up

[PR #21](https://github.com/Ujjwal160107/halo/pull/21) stayed separate. A temporary copy combining its `09845bb` revision and the sidebar changes passed 658 tests with three skipped and 64 focused browser checks. These covered the welcome heading, keyboard focus and live-region updates. The synthetic VoiceOver run completed, but the spoken output could not be verified.

To finish the check with a screen reader in VS Code, turn Halo's own speech off and open Chai Store. Answer once, refresh chats, then switch languages. Expect one reply and no replay. Make two distinct sandbox saves that keep the same error, then save a correct fix. Expect the failure once per save and the success once. Record the screen reader, version and what was heard.
