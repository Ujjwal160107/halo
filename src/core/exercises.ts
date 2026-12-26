import type { Language } from "../shared/view";
import type { Finding } from "./concept";

export type Simulation = "passed" | "incorrect" | "unsupported";

export interface Exercise {
  conceptId: string;
  /** File name inside the Chai Store's services folder. */
  file: string;
  /** The function the learner fixes and the simulator calls. */
  scopeName: string;
  messages: Record<Language, Record<"running" | Simulation, string>>;
}

/** Bundled exercises whose practice copy Halo can run. Each one needs a scenario in `simulate.ts`. */
export const EXERCISES = {
  orders: {
    conceptId: "n-plus-one",
    file: "orders.ts",
    scopeName: "getRecentOrders",
    messages: {
      english: {
        running: "Testing with 10 and 100 orders…",
        passed: "Passed with 10 and 100 orders. Two queries each, all customer names correct.",
        incorrect: "Return every order with its correct customer name in two queries. Check repeated customers too.",
        unsupported: "Couldn’t run this copy. Keep getRecentOrders(limit) and use the example database methods.",
      },
      hinglish: {
        running: "10 aur 100 orders ke saath test kar raha hoon…",
        passed: "10 aur 100 orders, dono mein sirf 2 queries. Har customer ka naam sahi hai!",
        incorrect: "Do queries mein har order ka sahi customer naam laao. Ek customer ke kai orders ho sakte hain.",
        unsupported: "Copy run nahi hui. getRecentOrders(limit) aur example ke database methods use karo.",
      },
      hindi: {
        running: "10 और 100 orders के साथ test कर रहा हूँ…",
        passed: "10 और 100 orders, दोनों में सिर्फ़ 2 queries। हर customer का नाम सही है!",
        incorrect: "दो queries में हर order का सही customer नाम लाओ। एक customer के कई orders हो सकते हैं।",
        unsupported: "Copy run नहीं हुई। getRecentOrders(limit) और example के database methods use करो।",
      },
    },
  },
  stock: {
    conceptId: "race-condition",
    file: "stock.ts",
    scopeName: "buyLastItem",
    messages: {
      english: {
        running: "Testing with buyers competing for the same stock…",
        passed: "Passed. Every item sold once, and only buyers who got one were told yes.",
        incorrect: "Some buyers got the wrong answer. Use updateMany with stock > 0 and a decrement of 1, then return true only when count is 1.",
        unsupported: "Couldn’t run this copy. Keep buyLastItem(id), use only the database methods and options listed at the top, and return true or false.",
      },
      hinglish: {
        running: "Ek hi stock ke liye kai buyers ke saath test kar raha hoon…",
        passed: "Sahi! Har item ek hi baar bika, aur haan sirf usi buyer ko mila jise item mila.",
        incorrect: "Kuch buyers ko galat jawab mila. updateMany mein stock > 0 par 1 decrement karo, aur count 1 ho tabhi true return karo.",
        unsupported: "Copy run nahi hui. buyLastItem(id) rakho, sirf upar likhe database methods aur options use karo, aur true ya false return karo.",
      },
      hindi: {
        running: "एक ही stock के लिए कई buyers के साथ test कर रहा हूँ…",
        passed: "सही! हर item एक ही बार बिका, और हाँ सिर्फ़ उसी buyer को मिला जिसे item मिला।",
        incorrect: "कुछ buyers को गलत जवाब मिला। updateMany में stock > 0 पर 1 decrement करो, और count 1 हो तभी true return करो।",
        unsupported: "Copy run नहीं हुई। buyLastItem(id) रखो, सिर्फ़ ऊपर लिखे database methods और options use करो, और true या false return करो।",
      },
    },
  },
} satisfies Record<string, Exercise>;

export type ExerciseId = keyof typeof EXERCISES;

/** `fileOf` says where this window keeps its copy of an example file. */
export function exerciseFor(finding: Finding, fileOf: (file: string) => string): ExerciseId | undefined {
  return (Object.keys(EXERCISES) as ExerciseId[]).find((id) => {
    const { conceptId, file, scopeName } = EXERCISES[id];
    return finding.conceptId === conceptId && finding.scopeName === scopeName && finding.file === fileOf(file);
  });
}
