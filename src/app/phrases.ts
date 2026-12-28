import type { Line } from "../core/concept";
import type { Unheard } from "./dictation";
import { isKeyProblem, type Language, type SarvamFailure, type Verdict } from "../shared/view";

type PerLanguage<T> = Record<Language, T>;
const line = (text: string, speech = text): Line => ({ text, speech });

/** Shown in Hindi, and spoken in Hinglish too. */
const HINDI_OPENERS: Record<Verdict, string> = {
  correct: "बिल्कुल सही।",
  partial: "आधा सही है।",
  incorrect: "अच्छा guess, पर देखो।",
  unsure: "कोई बात नहीं, साथ में देखते हैं।",
  ungraded: "अपने जवाब को इससे मिलाओ।",
};

/** How Halo opens a built-in reply. See "Voice" in DESIGN.md. */
export const OPENERS: PerLanguage<Record<Verdict, Line>> = {
  hinglish: {
    correct: line("Bilkul sahi.", HINDI_OPENERS.correct),
    partial: line("Aadha sahi hai.", HINDI_OPENERS.partial),
    incorrect: line("Achha guess, par dekho.", HINDI_OPENERS.incorrect),
    unsure: line("Koi baat nahi, saath mein dekhte hain.", HINDI_OPENERS.unsure),
    ungraded: line("Apne jawab ko isse milao.", HINDI_OPENERS.ungraded),
  },
  hindi: {
    correct: line(HINDI_OPENERS.correct),
    partial: line(HINDI_OPENERS.partial),
    incorrect: line(HINDI_OPENERS.incorrect),
    unsure: line(HINDI_OPENERS.unsure),
    ungraded: line(HINDI_OPENERS.ungraded),
  },
  english: {
    correct: line("Exactly right."),
    partial: line("Half right."),
    incorrect: line("Good guess, but look closer."),
    unsure: line("No problem, let's look together."),
    ungraded: line("Compare your answer with this."),
  },
};

const FAILURES: PerLanguage<Record<SarvamFailure, string>> = {
  hinglish: {
    key: "Sarvam ne key accept nahi ki. Nayi key daalo.",
    credits: "Sarvam credits khatam ho gaye. Tab tak built-in lesson chalega.",
    busy: "Sarvam abhi busy hai. Yeh built-in jawab hai, thodi der mein phir try karo.",
    offline: "Internet nahi mil raha. Yeh built-in jawab hai.",
    rejected: "Sarvam se sahi jawab nahi aaya. Yeh built-in jawab hai.",
  },
  hindi: {
    key: "Sarvam ने key accept नहीं की। नई key डालो।",
    credits: "Sarvam credits खत्म हो गए। तब तक built-in lesson चलेगा।",
    busy: "Sarvam अभी busy है। यह built-in जवाब है, थोड़ी देर में फिर try करो।",
    offline: "Internet नहीं मिल रहा। यह built-in जवाब है।",
    rejected: "Sarvam से सही जवाब नहीं आया। यह built-in जवाब है।",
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
  /** In place of the question while it is being written. */
  preparing: string;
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

export const NOTICES: PerLanguage<Notices> = {
  hinglish: {
    preparing: "Code dekh raha hoon, phir ek sawaal poochhunga…",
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
    notRead: "Agent ka kaam abhi padh nahi paaya. Built-in lessons chalte rahenge.",
    sandboxFailed: "Sandbox nahi khula. Dekho ki file abhi bhi wahan hai, phir try karo.",
    badSyntax: "Code abhi adhoora lag raha hai. Brackets check karo.",
    challengeBody: "Sandbox is file ki safe copy hai. Asli code nahi badlega.",
  },
  hindi: {
    preparing: "Code देख रहा हूँ, फिर एक सवाल पूछूँगा…",
    followUpNeedsKey: "आगे के सवालों के लिए Sarvam key चाहिए।",
    voiceNeedsKey: "बोलकर जवाब देने के लिए Sarvam key चाहिए। तब तक type कर सकते हो।",
    heardNothing: "कुछ सुनाई नहीं दिया। फिर से बोलो या type करो।",
    notTranscribed: "आवाज़ समझ नहीं पाया। फिर से बोलो या type करो।",
    micFailed: "Mic नहीं चला। तब तक type कर सकते हो।",
    noRecorderLinux: "Mic के लिए arecord (alsa-utils) या ffmpeg चाहिए। तब तक type कर सकते हो।",
    noRecorderMac: "Mic के लिए sox या ffmpeg चाहिए (brew install sox)। तब तक type कर सकते हो।",
    noRecorderWindows: "Windows पर voice अभी नहीं चलती। तब तक type कर सकते हो।",
    notSpoken: "आवाज़ अभी नहीं आ पाई। थोड़ी देर में फिर try करो।",
    followUpFailed: "अभी जवाब नहीं मिल पाया। थोड़ी देर में फिर पूछो।",
    notRead: "Agent का काम अभी पढ़ नहीं पाया। Built-in lessons चलते रहेंगे।",
    sandboxFailed: "Sandbox नहीं खुला। देखो कि file अभी भी वहाँ है, फिर try करो।",
    badSyntax: "Code अभी अधूरा लग रहा है। Brackets check करो।",
    challengeBody: "Sandbox इस file की safe copy है। असली code नहीं बदलेगा।",
  },
  english: {
    preparing: "Looking at the code, then I'll ask you something…",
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
    notRead: "I could not read the agent's changes. Built-in lessons still work.",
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

/** Why Halo has no words from the microphone. */
export function unheardNotice(language: Language, why: Unheard): Notice {
  if ("failure" in why) return failureNotice(language, why.failure, "notTranscribed");
  const notice = noticeOf(language, why.notice);
  return why.detail ? { ...notice, text: `${notice.text} (${why.detail})` } : notice;
}
