import type { Activity, AgentStatus, ConceptStatus, Language } from "../shared/view";

interface Strings {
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
  reveal: string;
  next: string;
  skip: string;
  sandbox: string;
  openAgain: string;
  hear: string;
  speak: string;
  stop: string;
  send: string;
  you: string;
  more: (n: string) => string;
  each: (items: string) => string;
  typed: string;
  becomes: string;
  status: Record<ConceptStatus, string>;
  learned: string;
  sound: string;
}

export const STRINGS: Record<Language, Strings> = {
  hinglish: {
    listening: "Sun raha hoon…",
    busy: { transcribing: "Samajh raha hoon…", thinking: "Soch raha hoon…" },
    placeholder: "Apna jawab likho",
    askMore: "Aur kuch poocho",
    empty: "Code likhte raho. Kuch seekhne layak dikha toh bataunga.",
    emptyHint: "Main JavaScript aur TypeScript files dekhta hoon jab woh save hoti hain.",
    agent: { working: "Claude kaam kar raha hai. Khatam hote hi poochhunga.", reading: "Dekh raha hoon Claude ne kya banaya…" },
    connectedHint: "Claude Code se juda hoon.",
    connect: "Connect Claude Code",
    written: "Claude ke kaam se AI ne banaya. Galti ho sakti hai.",
    example: "Try the example",
    addKey: "Add Sarvam key",
    addKeyHint: "Bolkar baat karne ke liye",
    reveal: "Pata nahi, samjhao",
    next: "Next lesson",
    skip: "Skip",
    sandbox: "Try a fix in sandbox",
    openAgain: "Open sandbox again",
    hear: "Sawaal suno",
    speak: "Bolkar jawab do",
    stop: "Ho gaya",
    send: "Send",
    you: "You",
    more: (n) => `aur ${n}, dikhane ke liye bahut zyada`,
    each: (items) => `Agar itne ${items} hon`,
    typed: "User ne likha",
    becomes: "Database ko mila",
    status: { met: "dekha", understood: "samjha", practised: "khud kiya" },
    learned: "Ab tak",
    sound: "Halo's voice",
  },
  english: {
    listening: "Listening…",
    busy: { transcribing: "Working out what you said…", thinking: "Thinking…" },
    placeholder: "Type your answer",
    askMore: "Ask a follow-up",
    empty: "Keep building. I'll tell you when there's something worth learning.",
    emptyHint: "I read JavaScript and TypeScript files when they are saved.",
    agent: { working: "Claude is working. I'll ask when it finishes.", reading: "Looking at what Claude built…" },
    connectedHint: "Connected to Claude Code.",
    connect: "Connect Claude Code",
    written: "Written by AI from Claude's work. It can be wrong.",
    example: "Try the example",
    addKey: "Add Sarvam key",
    addKeyHint: "To talk out loud",
    reveal: "I don't know, explain it",
    next: "Next lesson",
    skip: "Skip",
    sandbox: "Try a fix in sandbox",
    openAgain: "Open sandbox again",
    hear: "Hear the question",
    speak: "Answer by voice",
    stop: "Done",
    send: "Send",
    you: "You",
    more: (n) => `and ${n} more, too many to draw`,
    each: (items) => `If there are this many ${items}`,
    typed: "The user types",
    becomes: "The database receives",
    status: { met: "seen", understood: "understood", practised: "practised" },
    learned: "So far",
    sound: "Halo's voice",
  },
};
