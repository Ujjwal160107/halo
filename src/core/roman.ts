import { latinDigits } from "./grade";

/** How each consonant is usually typed. Letters with a dot below fall back to the plain letter. */
const CONSONANTS: Record<string, string> = {
  क्ष: "ksh|x", ज्ञ: "gy|gn|jn",
  क: "k|q", ख: "kh", ग: "g", घ: "gh", ङ: "n",
  च: "ch", छ: "c?chh?", ज: "j|z", झ: "jh?", ञ: "n",
  ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n",
  त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph|f", ब: "b", भ: "bh", म: "m",
  य: "y", र: "r", ल: "l", ळ: "l", व: "v|w",
  श: "sh", ष: "sh", स: "s", ह: "h",
  "ड़": "d|r", "ढ़": "dh|rh|d|r", "ग़": "gh?",
};
/** Each vowel as a letter of its own, as a sign on a consonant, and how it is typed. */
const VOWELS: [letter: string, sign: string, typed: string][] = [
  ["अ", "", "a"], ["आ", "ा", "aa?"], ["इ", "ि", "i"], ["ई", "ी", "ii?|ee"], ["उ", "ु", "u|oo"], ["ऊ", "ू", "uu?|oo"], ["ऋ", "ृ", "ri|ru"],
  ["ए", "े", "ei?|ey"], ["ऐ", "ै", "ai|ay|ei?"], ["ओ", "ो", "o"], ["औ", "ौ", "au|aw|ou?"], ["ऑ", "ॉ", "o|au|aa?"], ["ऍ", "ॅ", "e|ai?"],
];
const VOWEL_SOUNDS: Record<string, string> = Object.fromEntries(VOWELS.flatMap(([letter, sign, typed]) => [[letter, typed], [sign, typed]]));
/** Before a nasal, "में" is typed mein or main, and "क्यों" kyon or kyun. */
const NASAL: Record<string, string> = { "े": "ei?|ey|ai", ए: "ei?|ey|ai", "ो": "oo?|u", ओ: "oo?|u" };

const PARTS = new RegExp(`(क्ष|ज्ञ|[क-हळ]़?)(्|[ा-ौॅॉृ])?|([अ-औऍऑ])|([ंँ])|(ः)`, "gu");

/** Matches the usual ways to type one Hindi word in Roman letters. Undefined for signs it does not know. */
function soundOf(word: string): RegExp | undefined {
  const parts = [...word.matchAll(PARTS)];
  if (parts.map(([part]) => part).join("") !== word) return undefined;
  const typed = parts.map(([part, consonant, sign, vowel, nasal], i) => {
    const next = parts[i + 1];
    const last = !next;
    // तो and ये are often typed toh and yeh.
    const said = (letter: string, sounds: string) => `(?:${(next?.[4] && NASAL[letter]) || sounds})${last && /[ओोएे]/.test(letter) ? "h?" : ""}`;
    if (nasal) return "[nm]?";
    if (vowel) return `${i > 0 ? "y?" : ""}${said(vowel, VOWEL_SOUNDS[vowel]!)}`;
    if (!consonant) return "h?";
    const joined = parts[i - 1]?.[2] === "्";
    const sounds = CONSONANTS[consonant] ?? CONSONANTS[consonant[0]!]!;
    // वह and यह are often typed wo and ye.
    if (consonant === "ह" && last && !sign && i > 0) return "h?";
    const typedAs = `(?:${joined && consonant === "य" ? "y|i" : sounds})`;
    if (sign === "्") {
      const following = next && (CONSONANTS[next[1]!] ?? CONSONANTS[next[1]?.[0] ?? ""]);
      // अच्छा is typed achha or accha, and वक़्त waqt or waqat.
      return `${typedAs}${following?.replace("c?", "")[0] === sounds[0] ? "?" : ""}${next && i + 2 === parts.length && !next[2] ? "a?" : ""}`;
    }
    if (sign) return typedAs + (consonant === "ह" && sign === "ु" ? "(?:u|oo?)" : said(sign, VOWEL_SOUNDS[sign]!));
    // The vowel nobody writes: बहुत is typed bahut or bohot. It is silent at the end of all but the shortest words.
    if (last) return typedAs + (joined || i === 0 ? "a?" : "");
    return typedAs + (next[1] === "ह" ? "[aeo]?" : "[ae]?");
  });
  return new RegExp(`^${typed.join("")}$`, "i");
}

const DEVANAGARI = /\p{Script=Devanagari}/u;
const wordsIn = (text: string) =>
  latinDigits(text.normalize("NFC")).split(/\s+/).map((word) => word.replace(/^[,.;:!?।]+|[,.;:!?।]+$/g, "")).filter((word) => /[^-–—]/.test(word));
const letters = (word: string) => word.replace(/^[^\p{L}\p{M}\d]+|[^\p{L}\p{M}\d]+$|-/gu, "");

/** English words, code, numbers and quotes must come back as they were. Only a plain word may gain or lose its capital. */
const sameLatin = (word: string, roman: string) =>
  word === roman || (/^[A-Za-z][a-z]*$/.test(word) && word.slice(1) === roman.slice(1) && word[0]!.toLowerCase() === roman[0]!.toLowerCase());

/** Whether Hindi in Roman letters says what the Devanagari says, word by word. */
export function saysTheSame(roman: string, speech: string): boolean {
  if (DEVANAGARI.test(roman)) return false;
  const [said, typed] = [wordsIn(speech), wordsIn(roman)];
  const matches = (hindi: string, latin: string) => soundOf(letters(hindi))?.test(letters(latin)) ?? false;
  /** For each count of spoken words, how many typed words can go with them. */
  const reached = Array.from({ length: said.length + 2 }, () => new Set<number>());
  reached[0]!.add(0);
  said.forEach((word, i) => {
    for (const at of reached[i]!) {
      const [one, two] = [typed[at], typed[at + 1]];
      if (one === undefined) continue;
      if (!DEVANAGARI.test(word)) {
        if (sameLatin(word, one)) reached[i + 1]!.add(at + 1);
        continue;
      }
      if (matches(word, one)) reached[i + 1]!.add(at + 1);
      // Some words are written as one or as two, such as "kis ke liye" and "kiske liye".
      if (two !== undefined && matches(word, one + two)) reached[i + 1]!.add(at + 2);
      const after = said[i + 1];
      if (after && DEVANAGARI.test(after) && matches(word + after, one)) reached[i + 2]!.add(at + 1);
    }
  });
  return reached[said.length]!.has(typed.length);
}
