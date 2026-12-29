import { expect, it } from "vitest";
import { spokenParts } from "../src/app/spoken-parts";
import { SPEECH_LIMIT } from "../src/sarvam/client";

const words = (text: string) => text.split(/\s+/).join(" ");

it("speaks one paragraph at a time", () => {
  expect(spokenParts("A cache keeps a copy.\n\nThe first read saves it.")).toEqual(["A cache keeps a copy.", "The first read saves it."]);
  expect(spokenParts("")).toEqual([]);
});

it.each([["English", "This is said. "], ["Hindi", "यह cache की copy है। "], ["one endless sentence", "word "]])(
  "loses nothing of a paragraph over the limit in %s", (_, sentence) => {
    const long = sentence.repeat(600).trim();
    const parts = spokenParts(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => part.length <= SPEECH_LIMIT)).toBe(true);
    expect(words(parts.join(" "))).toBe(long);
    expect(parts.join("").length).toBeLessThanOrEqual(long.length);
  });

it("ends a clip at a sentence, or cuts a word only when there is no space", () => {
  expect(spokenParts("Use v1.5 now. Then stop here.", 20)).toEqual(["Use v1.5 now.", "Then stop here."]);
  expect(spokenParts("abcdefgh", 3)).toEqual(["abc", "def", "gh"]);
});
