import { calleePath, enclosingLoop, enclosingScope, stopsEarly, walk, type Node, type ParsedFile } from "../ast";
import { buildFinding, everyLanguage, same, type Concept, type Finding } from "../concept";
import { isBatch, pluralName, singular } from "../names";

const SAMPLE = 100;
const REQUEST = /^(fetch|axios|got|ky)$/;
/** A pause between requests is a choice, usually to respect a rate limit. */
const PAUSES = /\b(setTimeout|sleep|delay|wait)\s*\(/;

function isRequest(node: Node): boolean {
  if (node.type !== "CallExpression") return false;
  const path = calleePath(node);
  return !!path && REQUEST.test(path[0]!);
}

export const sequentialRequests: Concept = {
  id: "sequential-requests",
  title: "Waiting one by one",

  detect(file, fileName) {
    const findings: Finding[] = [];
    walk(file.root, (node, parents) => {
      if (node.type !== "AwaitExpression" || !isRequest(node.argument)) return;
      const loop = enclosingLoop(node, parents);
      // `while` loops usually page through results, where each request needs the last one.
      if (!loop?.sequential || !loop.over || loop.over.type === "ArrayExpression") return;
      // Trying servers until one answers has to happen in order.
      if (stopsEarly(loop.node) || PAUSES.test(file.text(loop.node))) return;
      const items = pluralName(loop.over);
      if (isBatch(items)) return;
      const line = node.loc!.start.line;
      findings.push(
        buildFinding(file, fileName, enclosingScope(parents), {
          conceptId: this.id,
          key: items,
          focus: node,
          block: loop.node,
          calls: [{ line, label: "request", repeats: true }],
          terms: ["await", "fetch", "Promise.all", items, "parallel"],
          detail: { items },
        }),
      );
    });
    return findings;
  },

  lesson(finding, language) {
    const items = finding.detail.items!;
    const item = singular(items);
    return {
      question: everyLanguage({
        hinglish: `Ek request 200 ms leti hai. ${SAMPLE} ${items} ke liye kitne seconds lagenge?`,
        hindi: {
          text: `एक request 200 ms लेती है। ${SAMPLE} ${items} के लिए कितने seconds लगेंगे?`,
          speech: `एक request 200 milliseconds लेती है। ${SAMPLE} ${items} के लिए कितने seconds लगेंगे?`,
        },
        english: same(`One request takes 200 ms. How many seconds do ${SAMPLE} ${items} take?`),
      })[language],
      facts: [
        `This code runs requests one at a time, never in parallel. The loop over ${items} awaits each request before starting the next.`,
        `At 200 ms each, ${SAMPLE} requests take ${SAMPLE} x 200 ms = 20 seconds.`,
        `Only as a possible fix for independent requests: start them together and await Promise.all. Ideally that takes about 200 ms here, not the current 20 seconds.`,
        `For very long lists, send them in batches so the other server is not overloaded.`,
      ],
      numeric: {
        units: ["second", "seconds", "sec", "s", "सेकंड", "सेकेंड"],
        answer: 20,
        close: [20000],
        sameAs: { units: ["ms", "millisecond", "milliseconds", "मिलीसेकंड"], answer: 20000 },
      },
      explanation: everyLanguage({
        hinglish: `Loop mein await har ${item} par rukta hai, isliye requests ek ke baad ek chalti hain: ${SAMPLE} x 200 ms, yaani 20 seconds. Ek saath bhejo toh lagbhag utna hi time lagega jitna sabse slow request leti hai.`,
        hindi: {
          text: `Loop में await हर ${item} पर रुकता है, इसलिए requests एक के बाद एक चलती हैं: ${SAMPLE} x 200 ms, यानी 20 seconds। एक साथ भेजो तो लगभग उतना ही time लगेगा जितना सबसे slow request लेती है।`,
          speech: `Loop में await हर ${item} पर रुकता है, इसलिए requests एक के बाद एक चलती हैं। ${SAMPLE} गुना 200 milliseconds, यानी 20 seconds। एक साथ भेजो तो लगभग उतना ही time लगेगा जितना सबसे slow request लेती है।`,
        },
        english: same(`await pauses the loop on every ${item}, so requests run one after another: ${SAMPLE} x 200 ms, or 20 seconds. Sent together, they take about as long as the slowest one.`),
      })[language],
      picture: {
        kind: "calls",
        rows: finding.calls,
        unit: { hinglish: "waits, one after another", hindi: "बार इंतज़ार, एक के बाद एक", english: "waits, one after another" }[language],
        items,
        sampleSize: SAMPLE,
      },
      notes: finding.calls.map((c) => ({
        line: c.line,
        text: { hinglish: `waits for every ${item}`, hindi: `हर ${item} के लिए रुकता है`, english: `waits for every ${item}` }[language],
        strong: true,
      })),
      challenge: {
        hinglish: {
          title: "Ab tum try karo: sab requests ek saath bhejo.",
          goal: "Goal: 1 wait",
          fixed: "Ho gaya! Ab requests line mein khadi nahi rehtin.",
          stillThere: "await abhi bhi loop ke andar hai. Pehle saare promises bana lo, phir ek saath wait karo.",
          removed: "Ab koi request ja hi nahi rahi. Requests rakho, bas wait karne ka tareeka badlo.",
        },
        hindi: {
          title: "अब तुम try करो: सब requests एक साथ भेजो।",
          goal: "Goal: सिर्फ़ 1 wait",
          fixed: "हो गया! अब requests line में खड़ी नहीं रहतीं।",
          stillThere: "await अभी भी loop के अंदर है। पहले सारे promises बना लो, फिर एक साथ wait करो।",
          removed: "अब कोई request जा ही नहीं रही। Requests रखो, बस wait करने का तरीका बदलो।",
        },
        english: {
          title: "Your turn: send all the requests together.",
          goal: "Goal: 1 wait",
          fixed: "Done! The requests no longer queue up.",
          stillThere: "await is still inside the loop. Create all the promises first, then wait for them together.",
          removed: "No request is sent any more. Keep the requests and change how you wait for them.",
        },
      }[language],
    };
  },

  stillDoesTheJob(file: ParsedFile) {
    let sends = false;
    walk(file.root, (node) => {
      sends ||= isRequest(node);
    });
    return sends;
  },

  callsAfterFix: (_, finding) => [{ line: finding.focus.line, label: "all together", repeats: false }],
};
