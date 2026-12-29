# Halo design system

Source of truth: the [Checkpoint 1 mockup](docs/checkpoints/halo-checkpoint.png). Tokens live in
`src/webview/style.css`; change them there and here together.

## Character

A calm friend with a lamp, sitting next to your editor. Warm charcoal room, one butter-yellow light.
**The yellow is the light: it falls only on the thing you should look at now.** If two things are yellow,
they must be the same idea in two places, such as line 14 and its hundred ticks.

## Colour

| Token | Dark | Light | Use |
|---|---|---|---|
| `--panel` | `#242320` | `#fbf7ee` | Panel background |
| `--raise` | `#1d1d1b` | `#f1eadb` | Input, inset areas |
| `--line` | `#35332e` | `#ddd3bf` | Dividers |
| `--ivory` | `#f4ecdc` | `#2b2721` | Primary text |
| `--soft` | `#cfc6b5` | `#4c463b` | Learner's words, secondary text |
| `--muted` | `#a29a8b` | `#6b6353` | Labels |
| `--butter` | `#f6d277` | `#7d5600` | The one thing to look at |
| `--butter-fill` | `#f6d277` | `#f6d277` | Primary button, mic while listening |
| `--mark` | `#f6d277` | `#a8760c` | Ticks and waveform: the same light, dark enough to see on a light panel |
| `--ink` | `#2a210c` | `#2a210c` | Text on butter fill |

The panel follows VS Code's light or dark theme. In high contrast it uses VS Code's own colours.
`--mark` on the panel is 10.7:1 in dark, 3.7:1 in light and, with VS Code's link colour, 9:1 in high contrast light.
Marks that carry meaning need at least 3:1.
Right and wrong are never shown by colour alone; the words say it.

## Type

**Anek Latin** and **Anek Devanagari**, bundled, because Hinglish mixes both scripts in one sentence and they
are drawn as one family. Code uses the editor's font.

| Role | Size | Weight |
|---|---|---|
| Question | 22–29px, scales with the panel | 600 |
| Explanation | 17px / 1.45 | 400 |
| Learner's words | 17px / 1.45, `--soft` | 400 |
| Label | 14px, `--muted` | 400 |
| Total | 52–76px, tabular figures | 600 |

Sentence case everywhere. No all-caps labels.

## Layout

- One column, 20px gutters (34px when the panel is wider than 480px). Speech sits in bubbles. Everything else has no card: sections are separated by space or one line.
- Order never changes: **question, conversation, picture, challenge, dock.**
- The dock (mic and text input) is always visible at the bottom.
- In a short panel the topics scroll inside themselves first, so the question and the dock can always be seen. Under 560px
  tall the mascot is 40px and sits beside the question.
- Must work from 260px wide. The total moves below the ticks under 420px.

## Components

**Mascot.** Pixel art at whole-number scales with `image-rendering: pixelated`. The large one appears once per screen, beside
the question or on the empty screen. Floats gently; stays still under reduced motion. It never blocks content.

**Chat.** Halo is beside everything it says: replies, explanations, quiz questions and verdicts, fix results, and what went wrong
with a topic. Its face is
40px, the art's own size, and stays still. Its words sit in a `--raise` bubble that points at it. The learner's words sit on
the right, in an outlined bubble with no face, labelled "You". Under 300px wide, Halo sits above its bubble. Buttons, pictures
and code stay outside the bubbles.

**Ticks.** One tick is one trip to the database. Never decorative. Ivory runs once, butter repeats. More than 200 are
summarised in words, so a tick always equals exactly one trip.

**Topic buttons.** Outlined, and they wrap. One the newest messages brought says "New" after its name, in words and never in butter. The picked topic turns butter and gains a tick mark, so colour is never the
only cue. While Halo prepares an explanation the others dim but keep keyboard focus. One line under it says which step
is really running: reading, writing, checking, writing again, or putting it into Hindi or Hinglish. Screen readers hear only the start and the answer. With a lesson open, topics fold into
one row above it. An explanation being read stays open when a lesson arrives by itself, at the same line.

**Error path.** For a swallowed error: what fails, where the error is lost, and the line that runs anyway, in that order and
in the learner's own code. Only the line that loses the error is butter.

**Notice.** One line above the dock. When a key would solve it, the button to add or replace the key sits beside it.

**Before and after.** When a fix changes the total, the old total stays beside it in words ("pehle 101"). It is never yellow.

**Steps.** Dekha, samjha, khud kiya. Each step reached gets a tick mark. No points, streaks or celebration.

**Chat quizzes.** The first choice sticks. Show the reason in words and name the right answer after a miss.
A first miss counts as met and brings the quiz back tomorrow. A first success counts as understood.
The longest overdue question gets the recall offer. A chat quiz opens in its original language beside the
current explanation, with the learner’s draft still in place.

**Editor highlight.** The focus line gets the butter band. End-of-line notes such as "runs for every order" appear
**only after** the learner answers, because they give the answer away.

**Voice bar.** The mic is an outline when idle, filled when listening, and absent where Halo cannot record. The waveform shows real input level, never a fake
animation, and a clock counts towards the 28-second limit. "Voice by Sarvam" shows while Sarvam is hearing or speaking.
A topic's question box has the same mic, only while an explanation is open, nothing is typed and no lesson is busy.
Both say "Opening the mic…" until sound arrives, and close when the learner can no longer see them.
While Halo talks, one row above the dock says so and can stop it; the text field stays usable. A long explanation is spoken
one paragraph at a time, so it starts sooner. The row stays from the first paragraph to the last.

**Ways in.** The learner's own project comes first: **Connect Claude Code** is the one lit button when there are no topics, and **Open your project** when there is no folder. The examples are plain links, and free access leaves them out.
Connect Claude Code and Connect Codex are equal links, only in a trusted project.

**Primary button.** One per screen, butter fill, says what happens: "Try a fix in sandbox".

## Voice

| Moment | Halo says |
|---|---|
| Correct | Bilkul sahi. *Then the reason.* |
| Partly right | Aadha sahi hai. *Then the missing half.* |
| Wrong | Achha guess. *Then walks the first two steps.* |
| Doesn't know | Koi baat nahi. *Then starts smaller.* |
| Nothing to teach | Code likhte raho. Kuch seekhne layak dikha toh bataunga. |

- "Tum", never "aap" or "tu". Hinglish keeps technical words in English.
- Two or three short sentences per turn. One idea.
- Never scolds, never says "obviously", never celebrates with confetti.
- Errors say what happened and what to do next.

## Motion

Two moments only: the mascot's float, and ticks filling in once after an answer (under 600ms).
Both are off under `prefers-reduced-motion`.

## Accessibility

Text contrast at least 4.5:1. Every control has a visible focus ring and a label. Each new reply and fix result
is announced once, through one polite live region that is never redrawn. When the control in focus goes away, focus moves to
what the learner does next, never away from where they have moved and never out of the editor. Everything voice can do, the keyboard can do.
