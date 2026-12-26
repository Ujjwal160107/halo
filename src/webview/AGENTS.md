# Halo frontend agent guide

You own the learner-facing sidebar of a VS Code extension. Work in this folder. The backend teammate owns chat discovery, model calls, credentials, grading and extension activation.

## Before editing

1. Check `git status --short` and preserve existing changes. Read [the brief](../../docs/FRONTEND.md), [design system](../../DESIGN.md) and [chat contract](../../docs/CHAT-TOPICS.md).
2. Trace the existing render flow in `main.ts`, the DOM helper in `dom.ts` and the message types in [view.ts](../shared/view.ts). Use the existing TypeScript, DOM helpers, CSS and bundled assets.
3. Check for `ViewState.chat`, the three topic actions and `topics.ts`. If present, refine the existing renderer. If missing, build a component against the documented fixture in a separate file such as `topic-list.ts`. Keep its state and callbacks local to the component. Use a temporary preview harness and leave production wiring to the integration step. Avoid creating a second host or changing shared types.

## Build in this order

- Render the source, selection reason, question and topic buttons. Add the switcher and refresh action. Keep short labels readable in a narrow sidebar.
- Cover loading, unavailable, missing-key, answer and retry states. Follow the existing English and Hinglish language setting. Keep technical terms intact.
- Preserve the current code lesson, typed draft and keyboard focus across redraws. Use text nodes for model content. Keep one VS Code API instance in the existing entry point.
- Run [the QA checklist](../../docs/FRONTEND-QA.md) and `npm run check`. Report changed files, checks actually run, screenshots using synthetic data, and any pending host integration.

Keep real transcripts, API keys and network requests out of the webview. If a new host action is needed, describe the payload and expected response for the backend teammate.
