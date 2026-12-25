import { enclosingScope, walk, type ParsedFile } from "../ast";
import { buildFinding, type Concept, type Finding } from "../concept";
import { same } from "./n-plus-one";

export const swallowedError: Concept = {
  id: "swallowed-error",
  title: "Swallowed error",

  detect(file, fileName) {
    const findings: Finding[] = [];
    walk(file.root, (node, parents) => {
      if (node.type !== "CatchClause" || node.body.body.length > 0) return;
      // A comment means someone decided this on purpose.
      if (/\/[/*]/.test(file.text(node.body))) return;
      const tryNode = parents.at(-1)!;
      const nth = findings.length;
      findings.push(
        buildFinding(file, fileName, enclosingScope(parents), {
          conceptId: this.id,
          key: String(nth),
          focus: node,
          block: tryNode,
          calls: [],
          terms: ["try", "catch", "error", "throw", "log"],
          detail: {},
        }),
      );
    });
    return findings;
  },

  lesson(finding, language) {
    const name = finding.scopeName ?? "yeh code";
    const hinglish = language === "hinglish";
    return {
      question: hinglish
        ? {
            text: `Agar try ke andar kuch fail ho jaaye, toh ${name} chalane wale ko kaise pata chalega?`,
            speech: `अगर try के अंदर कुछ fail हो जाए, तो ${name} चलाने वाले को कैसे पता चलेगा?`,
          }
        : same(`If something inside try fails, how does the caller of ${finding.scopeName ?? "this code"} find out?`),
      facts: [
        "The catch block is empty, so any error thrown inside try is discarded.",
        "The caller is not told: nothing is thrown again, returned or logged.",
        "Code after the try block keeps running as if everything succeeded.",
        "The fix is to handle the error, report it to the caller, or let it propagate.",
      ],
      explanation: hinglish
        ? {
            text: `Pata hi nahi chalega. Khaali catch error ko chupchaap nigal leta hai, aur aage ka code aise chalta hai jaise sab theek ho. Bug tab dikhta hai jab bahut der ho chuki hoti hai.`,
            speech: `पता ही नहीं चलेगा। खाली catch error को चुपचाप निगल लेता है, और आगे का code ऐसे चलता है जैसे सब ठीक हो। Bug तब दिखता है जब बहुत देर हो चुकी होती है।`,
          }
        : same(`They never find out. An empty catch silently throws the error away, and the code after it runs as if all went well. You notice only much later.`),
      notes: [{ line: finding.focus.line, text: "error disappears here", strong: true }],
      challenge: hinglish
        ? {
            title: "Ab tum try karo: error ko chhupne mat do.",
            goal: "Goal: failure is visible",
            fixed: "Ho gaya! Ab kuch toota toh pata chalega.",
            stillThere: "catch abhi bhi khaali hai. Error ko aage throw karo, ya caller ko batao.",
            removed: "Function hi hat gaya. Use wapas lao aur error handle karo.",
          }
        : {
            title: "Your turn: make the failure visible.",
            goal: "Goal: failure is visible",
            fixed: "Done! If something breaks, someone will know.",
            stillThere: "The catch is still empty. Throw the error again, or tell the caller.",
            removed: "The function is gone. Bring it back and handle the error.",
          },
    };
  },

  // Removing try/catch is a fair fix: the error then reaches the caller.
  stillDoesTheJob(file: ParsedFile, finding) {
    return finding.scopeName ? file.source.includes(finding.scopeName) : file.source.trim() !== "";
  },
};
