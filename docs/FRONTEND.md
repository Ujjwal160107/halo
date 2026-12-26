# Halo frontend brief

Start with the VS Code sidebar. A learner has just asked their coding assistant a question. They open Halo to decide what to learn while the assistant is still working. Their first useful action should be picking a topic.

## Check your starting point

The target flow starts when Halo opens in a trusted local project. The host ranks up to five topics per chat, selects a conversation and sends a state snapshot. Check for `ViewState.chat` in your checkout. If it is missing, follow the [agent guide](../src/webview/AGENTS.md) and use the sample snapshot to build independently of the backend.

| Area | Owner and files |
| --- | --- |
| Sidebar layout and interactions | Frontend · [main.ts](../src/webview/main.ts), [topic-list.ts](../src/webview/topic-list.ts), [style.css](../src/webview/style.css) |
| Copy and accessible controls | Frontend · [strings.ts](../src/webview/strings.ts), [dom.ts](../src/webview/dom.ts) |
| Message contract | Shared · [view.ts](../src/shared/view.ts). Coordinate changes with the host implementation. |
| Local chat reading, ranking, Sarvam, secrets and lesson progress | Backend · `src/extension/` and `src/app/` |

## First pass

1. **Make the chat recognizable.** Show Codex or Claude Code and the selection reason. For a recent chat show the time. Give the learner a compact switcher when there is more than one conversation. Use two topic names and a timestamp to distinguish similar chats. Keep Refresh reachable even in the empty state.
2. **Lead with the question.** Place the mascot near “I spotted these topics. What would you like to understand?” In Hinglish use “Yeh topics dikhe. Kya samajhna chahoge?” Keep technical labels in English. Move shared bilingual strings into the existing language table as you refine them.
3. **Make picking easy.** Let short labels wrap across rows. Long labels can take a full row. Highlight the selected topic with the butter accent and a non-colour cue. Keep the Chai Store example and connection controls visually secondary.
4. **Show the answer in place.** Announce loading once, then render the plain-text explanation and its closing question. Mark it as AI-generated. Let people choose another topic. The answer is a reading prompt. There is no graded chat reply or voice action for this flow yet.
5. **Respect active lessons.** When a code lesson is open, put topics in a disclosure above it. Keep the lesson, unsent input, progress, mic state and scroll position stable. A topic selection must never submit an answer to the code lesson.

Use the [design system](../DESIGN.md) and [checkpoint mockup](checkpoints/halo-checkpoint.png) for typography, colours and the mascot. Keep the language and sound controls in the header. Use the existing Anek fonts and CSS variables. Test at 240, 320 and 460 px in dark, light and high contrast. Keyboard focus should remain visible after each redraw. Respect reduced motion.

## Development loop

Run `npm ci` with Node 24 on a fresh clone. Run `npm run build`, then `code --extensionDevelopmentPath="$PWD" "$PWD"` from this repository. In the development window, open the Halo activity-bar icon. Rebuild after edits and use **Developer: Reload Window**. The [QA guide](FRONTEND-QA.md) covers fixtures, failures and the handoff checklist. The [chat contract](CHAT-TOPICS.md) explains the state transitions.
