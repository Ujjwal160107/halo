import type { Line } from "../core/concept";
import { isKeyProblem, type Language, type SarvamFailure, type Verdict } from "../shared/view";

type Both<T> = Record<Language, T>;
const line = (text: string, speech = text): Line => ({ text, speech });

/** How Halo opens a built-in reply. See "Voice" in DESIGN.md. */
export const OPENERS: Both<Record<Verdict, Line>> = {
  hinglish: {
    correct: line("Bilkul sahi.", "बिल्कुल सही।"),
    partial: line("Aadha sahi hai.", "आधा सही है।"),
    incorrect: line("Achha guess, par dekho.", "अच्छा guess, पर देखो।"),
    unsure: line("Koi baat nahi, saath mein dekhte hain.", "कोई बात नहीं, साथ में देखते हैं।"),
    ungraded: line("Apne jawab ko isse milao.", "अपने जवाब को इससे मिलाओ।"),
  },
  english: {
    correct: line("Exactly right."),
    partial: line("Half right."),
    incorrect: line("Good guess, but look closer."),
    unsure: line("No problem, let's look together."),
    ungraded: line("Compare your answer with this."),
  },
};

const FAILURES: Both<Record<SarvamFailure, string>> = {
  hinglish: {
    key: "Sarvam ne key accept nahi ki. Nayi key daalo.",
    credits: "Sarvam credits khatam ho gaye. Tab tak built-in lesson chalega.",
    busy: "Sarvam abhi busy hai. Yeh built-in jawab hai, thodi der mein phir try karo.",
    offline: "Internet nahi mil raha. Yeh built-in jawab hai.",
    rejected: "Sarvam se sahi jawab nahi aaya. Yeh built-in jawab hai.",
  },
  english: {
    key: "Sarvam did not accept the key. Add a new one.",
    credits: "Your Sarvam credits have run out. Built-in lessons still work.",
    busy: "Sarvam is busy. This is the built-in answer; try again shortly.",
    offline: "No connection. This is the built-in answer.",
    rejected: "Sarvam did not send a usable answer. This is the built-in one.",
  },
};

export interface Notice {
  text: string;
  aboutKey?: boolean;
}

interface Notices {
  followUpNeedsKey: string;
  voiceNeedsKey: string;
  heardNothing: string;
  notTranscribed: string;
  micFailed: string;
  noRecorderLinux: string;
  noRecorderMac: string;
  noRecorderWindows: string;
  notSpoken: string;
  followUpFailed: string;
  notRead: string;
  sandboxFailed: string;
  badSyntax: string;
  challengeBody: string;
}

export const NOTICES: Both<Notices> = {
  hinglish: {
    followUpNeedsKey: "Aage ke sawaalon ke liye Sarvam key chahiye.",
    voiceNeedsKey: "Bolkar jawab dene ke liye Sarvam key chahiye. Tab tak type kar sakte ho.",
    heardNothing: "Kuch sunai nahi diya. Phir se bolo ya type karo.",
    notTranscribed: "Awaaz samajh nahi paaya. Phir se bolo ya type karo.",
    micFailed: "Mic nahi chala. Tab tak type kar sakte ho.",
    noRecorderLinux: "Mic ke liye arecord (alsa-utils) ya ffmpeg chahiye. Tab tak type kar sakte ho.",
    noRecorderMac: "Mic ke liye sox ya ffmpeg chahiye (brew install sox). Tab tak type kar sakte ho.",
    noRecorderWindows: "Windows par voice abhi nahi chalti. Tab tak type kar sakte ho.",
    notSpoken: "Awaaz abhi nahi aa paayi. Thodi der mein phir try karo.",
    followUpFailed: "Abhi jawab nahi mil paaya. Thodi der mein phir poocho.",
    notRead: "Claude ka kaam abhi padh nahi paaya. Built-in lessons chalte rahenge.",
    sandboxFailed: "Sandbox nahi khula. Dekho ki file abhi bhi wahan hai, phir try karo.",
    badSyntax: "Code abhi adhoora lag raha hai. Brackets check karo.",
    challengeBody: "Sandbox is file ki safe copy hai. Asli code nahi badlega.",
  },
  english: {
    followUpNeedsKey: "Follow-up questions need a Sarvam key.",
    voiceNeedsKey: "Answering by voice needs a Sarvam key. You can type for now.",
    heardNothing: "I did not hear anything. Try again or type.",
    notTranscribed: "I could not make that out. Try again or type.",
    micFailed: "The microphone did not work. You can type for now.",
    noRecorderLinux: "Halo needs arecord (alsa-utils) or ffmpeg to use your microphone. You can type instead.",
    noRecorderMac: "Halo needs sox or ffmpeg to use your microphone (brew install sox). You can type instead.",
    noRecorderWindows: "Voice is not available on Windows yet. You can type instead.",
    notSpoken: "I could not say that just now. Try again shortly.",
    followUpFailed: "I could not get an answer just now. Ask again shortly.",
    notRead: "I could not read what Claude did just now. Built-in lessons still work.",
    sandboxFailed: "Sandbox did not open. Check that the file is still there, then try again.",
    badSyntax: "The code looks unfinished. Check your brackets.",
    challengeBody: "The sandbox is a safe copy of this file. Your code will not change.",
  },
};

export function noticeOf(language: Language, name: keyof Notices): Notice {
  return { text: NOTICES[language][name], aboutKey: name === "followUpNeedsKey" || name === "voiceNeedsKey" };
}

/** Names what went wrong with Sarvam. */
export function sarvamNotice(language: Language, failure: SarvamFailure): Notice {
  return { text: FAILURES[language][failure], aboutKey: isKeyProblem(failure) };
}

/** The learner can act on a key or credit problem, so it is named. Anything else gets the notice for what they were doing. */
export function failureNotice(language: Language, failure: SarvamFailure, otherwise: keyof Notices): Notice {
  return isKeyProblem(failure) ? sarvamNotice(language, failure) : noticeOf(language, otherwise);
}
