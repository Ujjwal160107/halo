import { SPEECH_LIMIT } from "../sarvam/client";

/** Between the paragraphs of a text and of its spoken script. */
export const PARAGRAPH = "\n\n";

/** A script in the order it is said, one clip each. A paragraph too long for one request ends at a sentence, so nothing is cut off. */
export const spokenParts = (speech: string, limit = SPEECH_LIMIT): string[] =>
  speech.split(PARAGRAPH).flatMap((paragraph) => split(paragraph.trim(), limit)).filter(Boolean);

function split(text: string, limit: number): string[] {
  if (text.length <= limit) return [text];
  const start = text.slice(0, limit);
  const sentence = start.match(/^.*[.?!।](?=\s)/s)?.[0].length;
  const cut = sentence ?? (start.lastIndexOf(" ") > 0 ? start.lastIndexOf(" ") : limit);
  return [text.slice(0, cut), ...split(text.slice(cut).trim(), limit)];
}
