# Halo · Checkpoint 2

Doublepacketmaggi · Resolution 04 · Learn a New Skill

## Which Sarvam product is working?

Bulbul v4 Flash, Sarvam’s text-to-speech model.

## What does it do?

Halo asks a developer a question in spoken Hinglish inside VS Code. In our Chai Store example, it asks how many database queries it takes to load 100 orders. The learner predicts 101, sees the repeated lookup, and fixes a practice copy. Halo checks that two queries still return the right customer for every order.

## How does it connect?

Halo reads the TypeScript syntax tree locally and counts the database calls. The VS Code extension sends the question to Sarvam’s `/text-to-speech` endpoint with `bulbul:v4-flash` and `hi-IN`. Bulbul returns WAV audio that the sidebar plays. Sarvam 105B explains the result, and a local simulator checks the learner’s fix with 10 and 100 orders.

## What else from Sarvam is working?

Prism checks the learner’s answer, and Sarvam 105B writes the explanation that Bulbul reads out. Learners can also answer by voice through Saaras v4. The recordings show typed answers.

## Recordings

- [15-second recording](halo-checkpoint-2.mp4), for the form
- [Full tour, 91 seconds](halo-demo.mp4): N+1 queries, race conditions, payment retries, missing indexes, chat topics, progress and English

Both are cut from one session of the real extension in VS Code, with live Sarvam calls. The only voice is Halo’s, from Bulbul v4 Flash. A script did the clicking and typing, and the AI chat is a sample. Waits and some replies are trimmed, the picture is zoomed, and captions are added.
