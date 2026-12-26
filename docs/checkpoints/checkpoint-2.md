# Halo · Checkpoint 2

Doublepacketmaggi · Resolution 04 · Learn a New Skill

## Which Sarvam product is working?

Bulbul v4 Flash, Sarvam’s text-to-speech model.

## What does it do?

Halo asks a developer a question in spoken Hinglish inside VS Code. In our Chai Store example, it asks how many database queries it takes to load 100 orders. The learner predicts 101, sees the repeated lookup, and fixes a practice copy. Halo checks that two queries still return the right customer for every order.

## How does it connect?

Halo reads the TypeScript syntax tree locally and counts the database calls. The VS Code extension sends the question to Sarvam’s `/text-to-speech` endpoint with `bulbul:v4-flash` and `hi-IN`. Bulbul returns WAV audio that the sidebar plays. Sarvam 105B explains the result, and a local simulator checks the learner’s fix with 10 and 100 orders.

## 15-second recording

[Download the MP4](halo-checkpoint-2.mp4)

Recorded in VS Code using the bundled Chai Store example and automated learner actions. Both speech clips are actual Bulbul output from the recorded lesson, paced to fit 15 seconds. The app computes the counts locally.
