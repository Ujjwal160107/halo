import type { Activity, AgentStatus, ConceptStatus, Language, SarvamFailure } from "../shared/view";

export interface Strings {
  listening: string;
  busy: Partial<Record<Activity, string>>;
  placeholder: string;
  askMore: string;
  empty: string;
  emptyHint: string;
  agent: Partial<Record<AgentStatus, string>>;
  connectedHint: string;
  connect: string;
  written: string;
  example: string;
  addKey: string;
  addKeyHint: string;
  /** What leaves the computer once there is a key. Keep in step with "Privacy" in the README. */
  keyShares: string;
  keySharesAgent: string;
  reveal: string;
  next: string;
  finish: string;
  waiting: (n: number) => string;
  before: (n: string) => string;
  steps: string;
  skip: string;
  skipFix: string;
  sandbox: string;
  openAgain: string;
  saveToCheck: string;
  hear: string;
  speak: string;
  stop: string;
  speaking: string;
  hush: string;
  send: string;
  you: string;
  more: (n: string) => string;
  each: (items: string) => string;
  typed: string;
  becomes: string;
  race: {
    title: string; unsafe: string; atomic: string;
    read: (stock: number) => string;
    write: (stock: number) => string;
    confirm: string;
    summary: (stock: number, confirmations: number) => string;
  };
  path: Record<"fails" | "lost" | "next", string>;
  showCode: string;
  replaceKey: string;
  status: Record<ConceptStatus, string>;
  learned: string;
  recallOffer: (title: string) => string;
  recallStart: string;
  /** Said beside a recall question, whose code is not the learner's. */
  recallSample: string;
  sound: string;
  topics: TopicStrings;
}

/** Copy for picking a topic from a coding chat. Topic names themselves stay as they are. */
interface TopicStrings {
  title: string;
  question: string;
  match: Record<"terminal" | "title" | "recent" | "chosen", string>;
  switcher: string;
  refresh: string;
  needsKey: string;
  explaining: (topic: string) => string;
  generated: string;
  unavailable: Record<"restricted" | "loading" | "empty" | "failed", { title: string; hint: string }>;
  errors: Record<SarvamFailure, string>;
  retry: string;
}

export const STRINGS: Record<Language, Strings> = {
  hinglish: {
    listening: "Sun raha hoon…",
    busy: { transcribing: "Samajh raha hoon…", thinking: "Soch raha hoon…" },
    placeholder: "Apna jawab likho",
    askMore: "Aur kuch poocho",
    empty: "Code likhte raho. Kuch seekhne layak dikha toh bataunga.",
    emptyHint: "Main JavaScript aur TypeScript files dekhta hoon jab woh save hoti hain.",
    agent: { working: "Agent kaam kar raha hai. Khatam hote hi poochhunga.", reading: "Dekh raha hoon agent ne kya banaya…" },
    connectedHint: "Coding agent se juda hoon.",
    connect: "Connect Claude Code",
    written: "Agent ke kaam se AI ne banaya. Galti ho sakti hai.",
    example: "Try the example",
    addKey: "Add Sarvam key",
    addKeyHint: "Bolkar baat karne ke liye",
    keyShares: "Key ke bina sab local hai. Key ke saath function, jawab aur topic names Sarvam ko jaate hain. Voice ka audio bhi text banane ke liye jaata hai. Dynamic Topics chalu karo toh chuni hui chat ke 1,200 characters tak bhi jaate hain. Filter kuch secrets miss kar sakta hai.",
    keySharesAgent: "Jude hue agent (Claude Code ya Codex) ka aakhri message aur badla hua code bhi ja sakta hai.",
    reveal: "Pata nahi, samjhao",
    next: "Next lesson",
    finish: "Finish lesson",
    waiting: (n) => (n === 1 ? "1 lesson aur hai" : `${n} lessons aur hain`),
    before: (n) => `pehle ${n}`,
    steps: "Tum kahan tak pahunche",
    skip: "Skip",
    skipFix: "Skip the fix",
    sandbox: "Try a fix in sandbox",
    openAgain: "Open sandbox again",
    saveToCheck: "Sandbox mein code badlo aur file save karo. Save hote hi main check karunga.",
    hear: "Sawaal suno",
    speak: "Bolkar jawab do",
    stop: "Ho gaya",
    speaking: "Bol raha hoon…",
    hush: "Awaaz roko",
    send: "Send",
    you: "You",
    more: (n) => `aur ${n}, dikhane ke liye bahut zyada`,
    each: (items) => `Agar itne ${items} hon`,
    typed: "User ne likha",
    becomes: "Database ko mila",
    race: {
      title: "Ek packet, do buyers", unsafe: "Alag steps", atomic: "Atomic update",
      read: n => `stock ${n} padha`, write: n => `stock ${n} likha`, confirm: "order pakka hua",
      summary: (stock, count) => `${count} order confirm hue. Stock bacha ${stock}.`,
    },
    path: { fails: "Agar yeh fail ho jaaye", lost: "Error yahin gayab ho jaata hai", next: "Yeh phir bhi chalta hai, jaise sab theek ho" },
    showCode: "Editor mein dikhao",
    replaceKey: "Replace key",
    status: { met: "dekha", understood: "samjha", practised: "khud kiya" },
    learned: "Ab tak",
    recallOffer: (title) => `“${title}” yaad hai?`,
    recallStart: "Ek sawaal poocho",
    recallSample: "Halo ka example, tumhara code nahi.",
    sound: "Halo's voice",
    topics: {
      title: "Chat topics",
      question: "Yeh topics dikhe. Kya samajhna chahoge?",
      match: { terminal: "Active terminal", title: "Khule tab se match hui", recent: "Sabse recent chat", chosen: "Tumne chuni" },
      switcher: "Chat badlo",
      refresh: "Refresh chats",
      needsKey: "Samjhane ke liye Sarvam key chahiye. Topic chuno, phir key daalo.",
      explaining: (topic) => `${topic} samjhane ki taiyari…`,
      generated: "AI ne banaya. Galti ho sakti hai.",
      unavailable: {
        restricted: { title: "Pehle is folder ko trust karo.", hint: "Uske baad hi main yahan ki chats dekh sakta hoon. Tab tak example try karo." },
        loading: { title: "Recent chats dekh raha hoon…", hint: "Yeh tumhare computer par hi hota hai." },
        empty: { title: "Abhi koi topic nahi dikha.", hint: "Apne coding assistant se kuch poocho, phir refresh karo." },
        failed: { title: "Chats padh nahi paaya.", hint: "Refresh karke phir try karo." },
      },
      errors: {
        key: "Sarvam ne key accept nahi ki. Nayi key daalo, phir try karo.",
        credits: "Sarvam credits khatam ho gaye. Credits add karo ya doosri key daalo.",
        busy: "Sarvam abhi busy hai. Thodi der mein phir try karo.",
        offline: "Internet nahi mil raha. Connection dekho, phir try karo.",
        rejected: "Is jawab ko verify nahi kar paaya, isliye nahi dikhaya. Phir try karo.",
      },
      retry: "Try again",
    },
  },
  english: {
    listening: "Listening…",
    busy: { transcribing: "Working out what you said…", thinking: "Thinking…" },
    placeholder: "Type your answer",
    askMore: "Ask a follow-up",
    empty: "Keep building. I'll tell you when there's something worth learning.",
    emptyHint: "I read JavaScript and TypeScript files when they are saved.",
    agent: { working: "Your agent is working. I'll ask when it finishes.", reading: "Looking at what your agent built…" },
    connectedHint: "Connected to a coding agent.",
    connect: "Connect Claude Code",
    written: "Written by AI from your agent's work. It can be wrong.",
    example: "Try the example",
    addKey: "Add Sarvam key",
    addKeyHint: "To talk out loud",
    keyShares: "Without a key, everything stays local. With one, Halo sends Sarvam the function, answers, and topic names. Voice recordings go to Sarvam for transcription. Enabling Dynamic Topics also shares up to 1,200 characters from the selected chat. Filtering can miss secrets.",
    keySharesAgent: "The connected agent (Claude Code or Codex) may also share its closing message and changed code.",
    reveal: "I don't know, explain it",
    next: "Next lesson",
    finish: "Finish lesson",
    waiting: (n) => `${n} more ${n === 1 ? "lesson" : "lessons"} waiting`,
    before: (n) => `was ${n}`,
    steps: "How far you have got",
    skip: "Skip",
    skipFix: "Skip the fix",
    sandbox: "Try a fix in sandbox",
    openAgain: "Open sandbox again",
    saveToCheck: "Change the code in the sandbox. Save the file and I'll check it.",
    hear: "Hear the question",
    speak: "Answer by voice",
    stop: "Done",
    speaking: "Speaking…",
    hush: "Stop the voice",
    send: "Send",
    you: "You",
    more: (n) => `and ${n} more, too many to draw`,
    each: (items) => `If there are this many ${items}`,
    typed: "The user types",
    becomes: "The database receives",
    race: {
      title: "One packet, two buyers", unsafe: "Separate steps", atomic: "Atomic update",
      read: n => `reads stock ${n}`, write: n => `writes stock ${n}`, confirm: "order confirmed",
      summary: (stock, count) => `${count} ${count === 1 ? "order" : "orders"} confirmed. Stock left ${stock}.`,
    },
    path: { fails: "If this fails", lost: "The error disappears here", next: "This still runs, as if all went well" },
    showCode: "Show in the editor",
    replaceKey: "Replace key",
    status: { met: "seen", understood: "understood", practised: "practised" },
    learned: "So far",
    recallOffer: (title) => `Do you remember “${title}”?`,
    recallStart: "Ask me a question",
    recallSample: "An example from Halo, not your code.",
    sound: "Halo's voice",
    topics: {
      title: "Chat topics",
      question: "I spotted these topics. What would you like to understand?",
      match: { terminal: "Active terminal", title: "Matches your open tab", recent: "Most recent chat", chosen: "You picked this" },
      switcher: "Switch chat",
      refresh: "Refresh chats",
      needsKey: "Explanations need a Sarvam key. Pick a topic to add one.",
      explaining: (topic) => `Getting ready to explain ${topic}…`,
      generated: "AI-generated. It can be wrong.",
      unavailable: {
        restricted: { title: "Trust this folder first.", hint: "I can only look at its chats after that. Try the example for now." },
        loading: { title: "Looking at your recent chats…", hint: "This happens on your computer." },
        empty: { title: "No topics to show yet.", hint: "Ask your coding assistant something, then refresh." },
        failed: { title: "I could not read your chats.", hint: "Refresh to try again." },
      },
      errors: {
        key: "Sarvam did not accept the key. Add a new one, then try again.",
        credits: "Your Sarvam credits have run out. Add credits or use another key.",
        busy: "Sarvam is busy. Try again shortly.",
        offline: "No connection. Check your internet, then try again.",
        rejected: "I could not verify this explanation, so I did not show it. Try again.",
      },
      retry: "Try again",
    },
  },
};

/** Said wherever a learner without a key starts. */
export const keyPrivacy = (strings: Strings, agent: AgentStatus) => (agent === "off" ? strings.keyShares : `${strings.keyShares} ${strings.keySharesAgent}`);
