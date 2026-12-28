import type { Activity, AgentStatus, ChatMatch, ConceptStatus, Language, SarvamFailure, TopicFinding, TopicStage, ViewState } from "../shared/view";

export interface Strings {
  listening: string;
  busy: Partial<Record<Activity, string>>;
  placeholder: string;
  askMore: string;
  followUpKey: string;
  empty: string;
  emptyHint: string;
  agent: Partial<Record<AgentStatus, string>>;
  connectedHint: string;
  connect: string;
  connectCodex: string;
  written: string;
  live: string;
  example: (hasKey: boolean) => string;
  raceExample: string;
  openFolder: string;
  /** Where Halo cannot record. */
  typeOnly: string;
  language: string;
  addKey: string;
  /** What works without a key, and what one adds. */
  keyGives: string;
  keySharesTitle: string;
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
  simulatedWait: (ms: number) => string;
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
  line: string;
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
  match: Record<ChatMatch, string>;
  /** Why the labels are not from the chat itself. `ai` needs no line, and `needsKey` already covers `no-key`. */
  finding: Record<Exclude<TopicFinding, "ai" | "no-key">, string>;
  /** Added to a finding only when there are labels to point at: before "off", after a reason the chat was not read. */
  keywordsOnly: string;
  showingKeywords: string;
  enableTopics: string;
  noTopics: { title: string; hint: string };
  switcher: string;
  refresh: string;
  needsKey: string;
  /** Beside a topic the newest messages brought. */
  fresh: string;
  explaining: (topic: string) => string;
  /** Under `explaining`, while it is prepared. */
  stages: Record<TopicStage, string>;
  generated: string;
  listen: string;
  quiz: string;
  correct: string;
  incorrect: string;
  ask: string;
  askAloud: string;
  playbackError: string;
  preparing: string;
  unavailable: Record<"restricted" | "loading" | "empty" | "failed", { title: string; hint: string }>;
  errors: Record<SarvamFailure, string>;
  retry: string;
}

/** The language menu, in order. `tag` tells screen readers and fonts what the words are in. */
export const LANGUAGES: Record<Language, { name: string; tag: string }> = {
  hinglish: { name: "Hinglish", tag: "hi-Latn" },
  hindi: { name: "हिंदी", tag: "hi" },
  english: { name: "English", tag: "en" },
};

export const STRINGS: Record<Language, Strings> = {
  hinglish: {
    listening: "Sun raha hoon…",
    busy: { opening: "Mic khol raha hoon…", transcribing: "Samajh raha hoon…", thinking: "Soch raha hoon…" },
    placeholder: "Apna jawab likho",
    askMore: "Aur kuch poocho",
    followUpKey: "Aur sawaal poochne ke liye Sarvam key daalo",
    empty: "Code likhte raho. Kuch seekhne layak dikha toh bataunga.",
    emptyHint: "Woh project kholo jismein tum Claude Code ya Codex use karte ho. Agent jo banayega, main usi se sikhaunga.",
    agent: { working: "Agent kaam kar raha hai. Khatam hote hi poochhunga.", reading: "Dekh raha hoon agent ne kya banaya…" },
    connectedHint: "Coding agent se juda hoon.",
    connect: "Claude Code se jodo",
    connectCodex: "Codex se jodo",
    written: "Agent ke kaam se AI ne banaya. Galti ho sakti hai.",
    live: "AI ne likha. Galti ho sakti hai.",
    example: (hasKey) => hasKey ? "Chai Store example try karo" : "Key ke bina Chai Store try karo",
    openFolder: "Project folder kholo",
    raceExample: "Aakhri item ki race try karo",
    typeOnly: "Is computer par Halo awaaz record nahi kar sakta. Jawab type karo.",
    language: "Bhasha",
    addKey: "Sarvam key daalo",
    keyGives: "Bina key ke bhi tum lesson kar sakte ho aur sandbox mein apna fix check kar sakte ho. Sarvam key se bolkar jawab do, apne shabdon mein likhe jawab par feedback lo aur aage ke sawaal poocho.",
    keySharesTitle: "Key ke saath kya share hota hai?",
    keyShares: "Key ke bina sab local hai. Key ke saath function, jawab aur topic names Sarvam ko jaate hain. Voice ka audio bhi text banane ke liye jaata hai. Dynamic Topics chalu ho toh Halo chuni hui chat se har baar 3,000 characters tak bhej sakta hai. Ismein API credits lagte hain. Filter kuch secrets miss kar sakta hai.",
    keySharesAgent: "Jude hue agent (Claude Code ya Codex) ka aakhri message aur badla hua code bhi ja sakta hai.",
    reveal: "Pata nahi, samjhao",
    next: "Agla lesson",
    finish: "Lesson khatam karo",
    waiting: (n) => (n === 1 ? "1 lesson aur hai" : `${n} lessons aur hain`),
    before: (n) => `pehle ${n}`,
    steps: "Tum kahan tak pahunche",
    skip: "Abhi chhodo",
    skipFix: "Fix chhodo",
    sandbox: "Sandbox mein fix try karo",
    openAgain: "Sandbox phir se kholo",
    saveToCheck: "Sandbox mein code badlo aur file save karo. Save hote hi main check karunga.",
    hear: "Sawaal suno",
    speak: "Bolkar jawab do",
    stop: "Ho gaya",
    speaking: "Bol raha hoon…",
    hush: "Awaaz roko",
    send: "Bhejo",
    you: "Tum",
    more: (n) => `aur ${n}, dikhane ke liye bahut zyada`,
    each: (items) => `Agar itne ${items} hon`,
    simulatedWait: (ms) => `Simulated DB wait, ek baar mein ek query, har query ${ms} ms.`,
    typed: "User ne likha",
    becomes: "Database ko mila",
    race: {
      title: "Ek packet, do buyers", unsafe: "Alag steps", atomic: "Atomic update",
      read: n => `ne stock ${n} padha`, write: n => `ne stock ${n} likha`, confirm: "ka order pakka hua",
      summary: (stock, count) => `${count} order confirm ${count === 1 ? "hua" : "hue"}. Stock bacha ${stock}.`,
    },
    path: { fails: "Agar yeh fail ho jaaye", lost: "Error yahin gayab ho jaata hai", next: "Yeh phir bhi chalta hai, jaise sab theek ho" },
    line: "Line",
    showCode: "Editor mein dikhao",
    replaceKey: "Key badlo",
    status: { met: "dekha", understood: "samjha", practised: "khud kiya" },
    learned: "Ab tak",
    recallOffer: (title) => `“${title}” yaad hai?`,
    recallStart: "Ek sawaal poocho",
    recallSample: "Halo ka example, tumhara code nahi.",
    sound: "Halo ki awaaz",
    topics: {
      title: "Chat ke topics",
      question: "Yeh topics dikhe. Kya samajhna chahoge?",
      match: {
        terminal: "Active terminal", title: "Khule tab se match hui", recent: "Sabse recent chat", chosen: "Tumne chuni",
        last: "Aakhri khuli chat",
        unmatched: "Khuli chat match nahi hui. Sabse recent dikha raha hoon",
        disconnected: "Khuli Claude chat ke liye Claude Code connect karna hoga. Sabse recent dikha raha hoon",
      },
      finding: {
        checking: "Latest messages padh raha hoon…",
        off: "Dynamic Topics poori baat-cheet padh sakta hai.",
        none: "Latest messages mein koi specific concept nahi mila.",
        filtered: "Latest messages private ya sirf code the, isliye nahi bheje.",
        key: "Sarvam ne key accept nahi ki, isliye topic search nahi hua.",
        credits: "Sarvam credits khatam hain, isliye topic search nahi hua.",
        busy: "Sarvam busy hai, isliye topic search nahi hua.",
        offline: "Internet nahi mila, isliye topic search nahi hua.",
        rejected: "Topic search ka jawab verify nahi hua.",
      },
      keywordsOnly: "Sirf keywords se match kiya.",
      showingKeywords: "Keyword matches dikha raha hoon.",
      enableTopics: "Dynamic Topics chalu karo",
      noTopics: { title: "Is chat mein abhi koi topic nahi.", hint: "Chat aage badhao, refresh karo, ya doosri chat chuno." },
      switcher: "Chat badlo",
      refresh: "Chats refresh karo",
      needsKey: "Samjhane ke liye Sarvam key chahiye. Topic chuno, phir key daalo.",
      fresh: "Naya",
      explaining: (topic) => `${topic} samjhane ki taiyari…`,
      stages: {
        reading: "Chat padhkar pehla draft likh raha hoon…",
        writing: "Pehla draft likh raha hoon…",
        checking: "Check kar raha hoon ki sab sahi hai…",
        rewriting: "Pehla draft theek nahi tha. Naya likh raha hoon…",
        translating: "Ab Hinglish mein likh raha hoon…",
      },
      listen: "Suno",
      quiz: "Chhota quiz",
      correct: "Bilkul sahi.",
      incorrect: "Sahi jawab hai",
      ask: "Is topic par apna sawaal poochho",
      askAloud: "Bolkar poochho",
      playbackError: "Awaaz nahi chali. Audio output check karke phir suno.",
      preparing: "Awaaz taiyaar ho rahi hai…",
      generated: "AI ne banaya. Galti ho sakti hai.",
      unavailable: {
        restricted: { title: "Folder Restricted Mode mein hai.", hint: "Source par bharosa hai toh status bar mein Restricted Mode se Trust chuno." },
        loading: { title: "Recent chats dekh raha hoon…", hint: "Dynamic Topics chalu ho toh Halo chat ke kuch hisse Sarvam ko bhej sakta hai." },
        empty: { title: "Abhi koi topic nahi dikha.", hint: "Claude Code ya Codex connect karo aur hamesha ki tarah kaam karo. Us chat ke topics yahan dikhenge." },
        failed: { title: "Chats padh nahi paaya.", hint: "Refresh karke phir try karo." },
      },
      errors: {
        key: "Sarvam ne key accept nahi ki. Nayi key daalo, phir try karo.",
        credits: "Sarvam credits khatam ho gaye. Credits add karo ya doosri key daalo.",
        busy: "Sarvam abhi busy hai. Thodi der mein phir try karo.",
        offline: "Internet nahi mil raha. Connection dekho, phir try karo.",
        rejected: "Is jawab ko verify nahi kar paaya, isliye nahi dikhaya. Phir try karo.",
      },
      retry: "Phir try karo",
    },
  },
  hindi: {
    listening: "सुन रहा हूँ…",
    busy: { opening: "Mic खोल रहा हूँ…", transcribing: "समझ रहा हूँ…", thinking: "सोच रहा हूँ…" },
    placeholder: "अपना जवाब लिखो",
    askMore: "और कुछ पूछो",
    followUpKey: "और सवाल पूछने के लिए Sarvam key डालो",
    empty: "Code लिखते रहो। कुछ सीखने लायक दिखा तो बताऊँगा।",
    emptyHint: "वह project खोलो जिसमें तुम Claude Code या Codex use करते हो। Agent जो बनाएगा, मैं उसी से सिखाऊँगा।",
    agent: { working: "Agent काम कर रहा है। खत्म होते ही पूछूँगा।", reading: "देख रहा हूँ agent ने क्या बनाया…" },
    connectedHint: "Coding agent से जुड़ा हूँ।",
    connect: "Claude Code से जोड़ो",
    connectCodex: "Codex से जोड़ो",
    written: "Agent के काम से AI ने बनाया। गलती हो सकती है।",
    live: "AI ने लिखा। गलती हो सकती है।",
    example: (hasKey) => hasKey ? "Chai Store का example try करो" : "बिना key के Chai Store try करो",
    openFolder: "Project folder खोलो",
    raceExample: "आखिरी item की race आज़माओ",
    typeOnly: "इस computer पर Halo आवाज़ record नहीं कर सकता। जवाब type करो।",
    language: "भाषा",
    addKey: "Sarvam key डालो",
    keyGives: "बिना key के भी तुम lesson कर सकते हो और sandbox में अपना fix जाँच सकते हो। Sarvam key से बोलकर जवाब दो, अपने शब्दों में लिखे जवाब पर feedback लो और आगे के सवाल पूछो।",
    keySharesTitle: "Key के साथ क्या share होता है?",
    keyShares: "Key के बिना सब local है। Key के साथ function, जवाब और topic names Sarvam को जाते हैं। Voice का audio भी text बनाने के लिए जाता है। Dynamic Topics चालू हो तो Halo चुनी हुई chat से हर बार 3,000 characters तक भेज सकता है। इसमें API credits लगते हैं। Filter से कुछ निजी जानकारी छूट सकती है।",
    keySharesAgent: "जुड़े हुए agent (Claude Code या Codex) का आखिरी message और बदला हुआ code भी जा सकता है।",
    reveal: "पता नहीं, समझाओ",
    next: "अगला lesson",
    finish: "Lesson खत्म करो",
    waiting: (n) => (n === 1 ? "1 lesson और है" : `${n} lessons और हैं`),
    before: (n) => `पहले ${n}`,
    steps: "तुम कहाँ तक पहुँचे",
    skip: "अभी छोड़ो",
    skipFix: "Fix छोड़ो",
    sandbox: "Sandbox में fix try करो",
    openAgain: "Sandbox फिर से खोलो",
    saveToCheck: "Sandbox में code बदलो और file save करो। Save होते ही मैं check करूँगा।",
    hear: "सवाल सुनो",
    speak: "बोलकर जवाब दो",
    stop: "हो गया",
    speaking: "बोल रहा हूँ…",
    hush: "आवाज़ रोको",
    send: "भेजो",
    you: "तुम",
    more: (n) => `और ${n}, दिखाने के लिए बहुत ज़्यादा`,
    each: (items) => `अगर इतने ${items} हों`,
    simulatedWait: (ms) => `Simulated DB wait, एक बार में एक query, हर query ${ms} ms।`,
    typed: "User ने लिखा",
    becomes: "Database को मिला",
    race: {
      title: "एक packet, दो buyers", unsafe: "अलग steps", atomic: "एक atomic update",
      read: n => `ने stock ${n} पढ़ा`, write: n => `ने stock ${n} लिखा`, confirm: "का order पक्का हुआ",
      summary: (stock, count) => `${count} order confirm ${count === 1 ? "हुआ" : "हुए"}। Stock बचा ${stock}।`,
    },
    path: { fails: "अगर यह fail हो जाए", lost: "Error यहीं गायब हो जाता है", next: "यह फिर भी चलता है, जैसे सब ठीक हो" },
    line: "लाइन",
    showCode: "Editor में दिखाओ",
    replaceKey: "Key बदलो",
    status: { met: "देखा", understood: "समझा", practised: "खुद किया" },
    learned: "अब तक",
    recallOffer: (title) => `“${title}” याद है?`,
    recallStart: "एक सवाल पूछो",
    recallSample: "Halo का example, तुम्हारा code नहीं।",
    sound: "Halo की आवाज़",
    topics: {
      title: "Chat के topics",
      question: "ये topics दिखे। क्या समझना चाहोगे?",
      match: {
        terminal: "चालू terminal", title: "खुले tab से match हुई", recent: "सबसे recent chat", chosen: "तुमने चुनी",
        last: "आखिरी खुली chat",
        unmatched: "खुली chat match नहीं हुई। सबसे recent दिखा रहा हूँ",
        disconnected: "खुली Claude chat के लिए Claude Code connect करना होगा। सबसे recent दिखा रहा हूँ",
      },
      finding: {
        checking: "Latest messages पढ़ रहा हूँ…",
        off: "Dynamic Topics पूरी बातचीत पढ़ सकता है।",
        none: "Latest messages में कोई specific concept नहीं मिला।",
        filtered: "Latest messages private या सिर्फ़ code थे, इसलिए नहीं भेजे।",
        key: "Sarvam ने key accept नहीं की, इसलिए topic search नहीं हुआ।",
        credits: "Sarvam credits खत्म हैं, इसलिए topic search नहीं हुआ।",
        busy: "Sarvam busy है, इसलिए topic search नहीं हुआ।",
        offline: "Internet नहीं मिला, इसलिए topic search नहीं हुआ।",
        rejected: "Topic search का जवाब verify नहीं हुआ।",
      },
      keywordsOnly: "सिर्फ़ keywords से match किया।",
      showingKeywords: "Keyword matches दिखा रहा हूँ।",
      enableTopics: "Dynamic Topics चालू करो",
      noTopics: { title: "इस chat में अभी कोई topic नहीं।", hint: "Chat आगे बढ़ाओ, refresh करो, या दूसरी chat चुनो।" },
      switcher: "Chat बदलो",
      refresh: "Chats refresh करो",
      needsKey: "समझाने के लिए Sarvam key चाहिए। Topic चुनो, फिर key डालो।",
      fresh: "नया",
      explaining: (topic) => `${topic} समझाने की तैयारी…`,
      stages: {
        reading: "Chat पढ़कर पहला draft लिख रहा हूँ…",
        writing: "पहला draft लिख रहा हूँ…",
        checking: "Check कर रहा हूँ कि सब सही है…",
        rewriting: "पहला draft ठीक नहीं था। नया लिख रहा हूँ…",
        translating: "अब हिंदी में लिख रहा हूँ…",
      },
      listen: "सुनो",
      quiz: "छोटा quiz",
      correct: "बिल्कुल सही।",
      incorrect: "सही जवाब है",
      ask: "इस topic पर अपना सवाल पूछो",
      askAloud: "बोलकर पूछो",
      playbackError: "आवाज़ नहीं चली। Audio output जाँचकर फिर सुनो।",
      preparing: "आवाज़ तैयार हो रही है…",
      generated: "AI ने बनाया। गलती हो सकती है।",
      unavailable: {
        restricted: { title: "Folder Restricted Mode में है।", hint: "Source पर भरोसा है तो status bar में Restricted Mode से Trust चुनो।" },
        loading: { title: "Recent chats देख रहा हूँ…", hint: "Dynamic Topics चालू हो तो Halo chat के कुछ हिस्से Sarvam को भेज सकता है।" },
        empty: { title: "अभी कोई topic नहीं दिखा।", hint: "Claude Code या Codex connect करो और हमेशा की तरह काम करो। उस chat के topics यहाँ दिखेंगे।" },
        failed: { title: "Chats पढ़ नहीं पाया।", hint: "Refresh करके फिर try करो।" },
      },
      errors: {
        key: "Sarvam ने key accept नहीं की। नई key डालो, फिर try करो।",
        credits: "Sarvam credits खत्म हो गए। Credits add करो या दूसरी key डालो।",
        busy: "Sarvam अभी busy है। थोड़ी देर में फिर try करो।",
        offline: "Internet नहीं मिल रहा। Connection देखो, फिर try करो।",
        rejected: "इस जवाब को verify नहीं कर पाया, इसलिए नहीं दिखाया। फिर try करो।",
      },
      retry: "फिर try करो",
    },
  },
  english: {
    listening: "Listening…",
    busy: { opening: "Opening the mic…", transcribing: "Working out what you said…", thinking: "Thinking…" },
    placeholder: "Type your answer",
    askMore: "Ask a follow-up",
    followUpKey: "Add a Sarvam key to ask follow-ups",
    empty: "Keep building. I'll tell you when there's something worth learning.",
    emptyHint: "Open the project where you use Claude Code or Codex. I'll teach you from what your agent builds there.",
    agent: { working: "Your agent is working. I'll ask when it finishes.", reading: "Looking at what your agent built…" },
    connectedHint: "Connected to a coding agent.",
    connect: "Connect Claude Code",
    connectCodex: "Connect Codex",
    written: "Written by AI from your agent's work. It can be wrong.",
    live: "Written by AI. It can be wrong.",
    example: (hasKey) => hasKey ? "Try the Chai Store example" : "Try Chai Store without a key",
    openFolder: "Open your project",
    raceExample: "Try the last item race",
    typeOnly: "Halo cannot record on this computer. Type your answer.",
    language: "Language",
    addKey: "Add Sarvam key",
    keyGives: "Lessons, the sandbox and fix checks work without a key. A Sarvam key adds voice, feedback on answers in your own words, and follow-up questions.",
    keySharesTitle: "What is shared with a key?",
    keyShares: "Without a key, everything stays local. With one, Halo sends Sarvam the function, answers, and topic names. Voice recordings go to Sarvam for transcription. If you enable Dynamic Topics, Halo can send up to 3,000 characters from the selected chat per request. This uses API credits. Filtering can miss secrets.",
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
    simulatedWait: (ms) => `Simulated DB wait at ${ms} ms per query, one at a time.`,
    typed: "The user types",
    becomes: "The database receives",
    race: {
      title: "One packet, two buyers", unsafe: "Separate steps", atomic: "Atomic update",
      read: n => `reads stock ${n}`, write: n => `writes stock ${n}`, confirm: "order confirmed",
      summary: (stock, count) => `${count} ${count === 1 ? "order" : "orders"} confirmed. Stock left ${stock}.`,
    },
    path: { fails: "If this fails", lost: "The error disappears here", next: "This still runs, as if all went well" },
    line: "Line",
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
      match: {
        terminal: "Active terminal", title: "Matches your open tab", recent: "Most recent chat", chosen: "You picked this",
        last: "Last chat you had open",
        unmatched: "Could not match your open chat. Showing the most recent",
        disconnected: "Your open Claude chat needs Claude Code connected. Showing the most recent",
      },
      finding: {
        checking: "Reading the latest messages…",
        off: "Dynamic Topics can read the discussion itself.",
        none: "No specific concept found in the latest messages.",
        filtered: "The latest messages were held back as private or only code.",
        key: "Topic search failed: Sarvam did not accept the key.",
        credits: "Topic search failed: your Sarvam credits have run out.",
        busy: "Topic search failed: Sarvam is busy.",
        offline: "Topic search failed: no connection.",
        rejected: "Topic search failed: the result could not be verified.",
      },
      keywordsOnly: "Matched by keywords only.",
      showingKeywords: "Showing keyword matches.",
      enableTopics: "Turn on Dynamic Topics",
      noTopics: { title: "No topics in this chat yet.", hint: "Continue the chat and refresh, or switch to another chat." },
      switcher: "Switch chat",
      refresh: "Refresh chats",
      needsKey: "Explanations need a Sarvam key. Pick a topic to add one.",
      fresh: "New",
      explaining: (topic) => `Getting ready to explain ${topic}…`,
      stages: {
        reading: "Reading the chat and writing a first draft…",
        writing: "Writing a first draft…",
        checking: "Checking that it is correct…",
        rewriting: "The first draft was not good enough. Writing another…",
        translating: "Putting it into your language…",
      },
      listen: "Listen",
      quiz: "Quick quiz",
      correct: "Correct.",
      incorrect: "The correct answer is",
      ask: "Ask your own question about this topic",
      askAloud: "Ask by voice",
      playbackError: "Playback failed. Check your audio output and try listening again.",
      preparing: "Preparing audio…",
      generated: "AI-generated. It can be wrong.",
      unavailable: {
        restricted: { title: "This folder is in Restricted Mode.", hint: "Only if you trust its source, select Restricted Mode in the status bar and choose Trust." },
        loading: { title: "Looking at your recent chats…", hint: "If you enable Dynamic Topics, Halo can send chat excerpts to Sarvam." },
        empty: { title: "No topics to show yet.", hint: "Connect Claude Code or Codex, then work as usual. Topics from that chat show up here." },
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

type FreeWords = Pick<Strings, "followUpKey" | "keyGives" | "keySharesTitle" | "keyShares"> & {
  start: string;
  ownKey: string;
  needsStart: string;
  usedUp: string;
  searchUsedUp: string;
};

/** Said instead of the words about a key while Halo's free access is on offer or in use. */
export const FREE: Record<Language, FreeWords> = {
  hinglish: {
    start: "Free mein shuru karo",
    ownKey: "Apni key daalo",
    followUpKey: "Aur sawaal poochne ke liye free mein shuru karo",
    keyGives: "Claude Code ya Codex ne tumhare project mein jo kiya, Halo woh bolkar ya likhkar samjhata hai. Key ya sign-up nahi chahiye.",
    keySharesTitle: "Shuru karne par kya share hota hai?",
    keyShares: "Shuru karne se pehle sab local hai. Uske baad function, jawab, topic names aur chuni hui chat se har baar 3,000 characters tak Halo ke server se hokar Sarvam ko jaate hain. Voice ka audio bhi text banane ke liye jaata hai. Halo ka server yeh save nahi karta, sirf daily limit ke liye requests ginta hai. Filter kuch secrets miss kar sakta hai.",
    needsStart: "Topic chuno aur shuru karo. Free hai.",
    usedUp: "Aaj ke free lessons khatam ho gaye. Apni Sarvam key daalo ya kal aao.",
    searchUsedUp: "Aaj ke free lessons khatam hain, isliye topic search nahi hua.",
  },
  hindi: {
    start: "Free में शुरू करो",
    ownKey: "अपनी key डालो",
    followUpKey: "और सवाल पूछने के लिए free में शुरू करो",
    keyGives: "Claude Code या Codex ने तुम्हारे project में जो किया, Halo वह बोलकर या लिखकर समझाता है। Key या sign-up नहीं चाहिए।",
    keySharesTitle: "शुरू करने पर क्या share होता है?",
    keyShares: "शुरू करने से पहले सब local है। उसके बाद function, जवाब, topic names और चुनी हुई chat से हर बार 3,000 characters तक Halo के server से होकर Sarvam को जाते हैं। Voice का audio भी text बनाने के लिए जाता है। Halo का server यह save नहीं करता, सिर्फ़ daily limit के लिए requests गिनता है। Filter से कुछ निजी जानकारी छूट सकती है।",
    needsStart: "Topic चुनो और शुरू करो। Free है।",
    usedUp: "आज के free lessons खत्म हो गए। अपनी Sarvam key डालो या कल आओ।",
    searchUsedUp: "आज के free lessons खत्म हैं, इसलिए topic search नहीं हुआ।",
  },
  english: {
    start: "Start free",
    ownKey: "Add your own key",
    followUpKey: "Start free to ask follow-ups",
    keyGives: "Halo explains what Claude Code or Codex did in your project, by voice or in text. No key or sign-up needed.",
    keySharesTitle: "What is shared when I start?",
    keyShares: "Until you start, everything stays local. After that, the function, your answers, topic names and up to 3,000 characters from the selected chat per request go to Sarvam through Halo's server. Voice recordings go too, for transcription. Halo's server does not save any of it, and only counts requests to keep a daily limit. Filtering can miss secrets.",
    needsStart: "Pick a topic to start. It's free.",
    usedUp: "Today's free lessons are used up. Add your own Sarvam key, or come back tomorrow.",
    searchUsedUp: "Topic search stopped: today's free lessons are used up.",
  },
};

/** The one place that decides whether the panel talks about a key or about free access. */
export function stringsFor({ language, freeAccess }: Pick<ViewState, "language" | "freeAccess">): Strings {
  const strings = STRINGS[language];
  if (!freeAccess) return strings;
  const { start, ownKey, needsStart, usedUp, searchUsedUp, ...words } = FREE[language];
  const { topics } = strings;
  return {
    ...strings,
    ...words,
    addKey: start,
    replaceKey: ownKey,
    topics: {
      ...topics,
      needsKey: needsStart,
      finding: { ...topics.finding, credits: searchUsedUp },
      errors: { ...topics.errors, credits: usedUp },
    },
  };
}
