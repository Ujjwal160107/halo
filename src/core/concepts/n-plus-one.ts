import { enclosingLoop, enclosingScope, walk, type Node, type ParsedFile, type Scope } from "../ast";
import { buildFinding, everyLanguage, same, type Concept, type Finding } from "../concept";
import { databaseRead, type DatabaseRead } from "../database";
import { isBatch, isConstantName, pluralName, singular } from "../names";
import { totalCalls, type CallRow } from "../../shared/view";

const SAMPLE = 100;

interface Read extends DatabaseRead {
  node: Node;
  scope: Scope;
  loop?: { node: Node; items: string; goesThroughList: boolean; fixed: boolean };
}

function databaseReads(file: ParsedFile): Read[] {
  const reads: Read[] = [];
  walk(file.root, (node, parents) => {
    if (node.type !== "CallExpression") return;
    const read = databaseRead(node);
    if (!read) return;
    const loop = enclosingLoop(node, parents);
    // A short list written in the code never grows.
    const grows = loop && loop.over?.type !== "ArrayExpression";
    reads.push({
      ...read,
      node,
      scope: enclosingScope(parents),
      loop: grows ? { node: loop.node, items: pluralName(loop.over), goesThroughList: !!loop.over, fixed: isConstantName(loop.over) } : undefined,
    });
  });
  return reads;
}

const label = (read: Read) => read.model ?? read.method;

export const nPlusOne: Concept = {
  id: "n-plus-one",
  title: "N+1 query",
  scene: "Someone opens the part of the app that needs this list, and it loads the amount in their question. Ask how many queries run for it.",
  giveaway: /N\s*\+\s*1|\bloop|लूप|separate|अलग/iu,

  detect(file, fileName) {
    const reads = databaseReads(file);
    const findings: Finding[] = [];
    const seen = new Set<Node>();
    for (const read of reads) {
      if (!read.loop?.goesThroughList || isBatch(read.loop.items) || seen.has(read.loop.node)) continue;
      seen.add(read.loop.node);
      const together = reads.filter((r) => r.scope.node === read.scope.node && (!r.loop || r.loop.node === read.loop!.node));
      const calls: CallRow[] = together.map((r) => ({
        line: r.node.loc!.start.line,
        label: label(r),
        repeats: !!r.loop,
      }));
      findings.push(
        buildFinding(file, fileName, read.scope, {
          conceptId: this.id,
          key: `${read.loop.items}.${label(read)}.${read.method}`,
          focus: (read.node as { callee?: Node }).callee ?? read.node,
          block: read.loop.node,
          calls,
          quiet: read.loop.fixed,
          // Not "N+1": Saaras then hears it when a learner says "ek sau ek", which is the answer.
          terms: [read.method, read.loop.items, ...calls.map((c) => c.label), "query", "loop"],
          detail: {
            items: read.loop.items,
            method: read.method,
            models: [...new Set(together.map((r) => r.model).filter(Boolean))].join(","),
          },
        }),
      );
    }
    return findings;
  },

  lesson(finding, language) {
    const items = finding.detail.items!;
    const item = singular(items);
    const method = finding.detail.method!;
    const once = finding.calls.filter((c) => !c.repeats).length;
    const perItem = finding.calls.length - once;
    const total = totalCalls(finding.calls, SAMPLE);
    const goal = totalCalls(finding.calls, 1);
    return {
      question: everyLanguage({
        hinglish: `${SAMPLE} ${items} load karne par kitni queries chalengi?`,
        hindi: same(`${SAMPLE} ${items} load करने पर कितनी queries चलेंगी?`),
        english: same(`How many queries run when this loads ${SAMPLE} ${items}?`),
      })[language],
      facts: [
        `The ${once} fixed database call(s) outside the loop in ${finding.scopeName ?? "this file"} are added to the per-item queries. They run just once, before or after the loop.${once === 1 && perItem === 1 ? " This outside call is the extra one in N+1." : ""}`,
        `Inside the loop over ${items}, ${perItem} database call(s) run again for every ${item}.`,
        `For ${SAMPLE} ${items} that is ${once} + ${perItem} x ${SAMPLE} = ${total} queries.`,
        `This is the N+1 query problem. The usual fix is to load all related rows in one query and match them in memory.`,
      ],
      numeric: { units: ["query", "queries", "क्वेरी"], answer: total, close: [perItem * SAMPLE] },
      explanation: everyLanguage({
        hinglish: `Loop mein ${method} har ${item} ke liye ek alag query chalata hai. ${SAMPLE} ${items} matlab total ${total} queries. Ise N+1 problem kehte hain.`,
        hindi: {
          text: `Loop में ${method} हर ${item} के लिए एक अलग query चलाता है। ${SAMPLE} ${items} मतलब total ${total} queries। इसे N+1 problem कहते हैं।`,
          speech: `Loop में ${method} हर ${item} के लिए एक अलग query चलाता है। ${SAMPLE} ${items} मतलब total ${total} queries। इसे N plus one problem कहते हैं।`,
        },
        english: same(`Inside the loop, ${method} runs a separate query for every ${item}. With ${SAMPLE} ${items} that is ${total} queries. This is called the N+1 problem.`),
      })[language],
      picture: { kind: "calls", rows: finding.calls, unit: "queries", simulatedQueryMs: 10, items, sampleSize: SAMPLE },
      notes: finding.calls.map((c) => ({
        line: c.line,
        text: (c.repeats
          ? { hinglish: `har ${item} ke liye chalta hai`, hindi: `हर ${item} के लिए चलता है`, english: `runs for every ${item}` }
          : { hinglish: "ek baar chalta hai", hindi: "एक बार चलता है", english: "runs once" })[language],
        strong: c.repeats,
      })),
      challenge: {
        hinglish: {
          title: `Ab tum try karo: ${total} ko ${goal} bana do.`,
          goal: `Goal: ${goal} ${goal === 1 ? "query" : "queries"}`,
          fixed: `Ho gaya! Ab ${items} kitne bhi hon, queries nahi badhengi.`,
          stillThere: `Query abhi bhi loop ke andar hai. Socho: saare ids ek saath bhej sakte ho kya?`,
          removed: `Loop se query hat gayi, par ab data hi load nahi ho raha. Use ek hi query mein lao.`,
        },
        hindi: {
          title: `अब तुम try करो: ${total} को ${goal} बना दो।`,
          goal: `Goal: सिर्फ़ ${goal} ${goal === 1 ? "query" : "queries"}`,
          fixed: `हो गया! अब ${items} कितने भी हों, queries नहीं बढ़ेंगी।`,
          stillThere: `Query अभी भी loop के अंदर है। सोचो: क्या सारे ids एक साथ भेज सकते हो?`,
          removed: `Loop से query हट गई, पर अब data ही load नहीं हो रहा। उसे एक ही query में लाओ।`,
        },
        english: {
          title: `Your turn: turn ${total} into ${goal}.`,
          goal: `Goal: ${goal} ${goal === 1 ? "query" : "queries"}`,
          fixed: `Done! The number of queries no longer grows with ${items}.`,
          stillThere: `The query is still inside the loop. Could you send all the ids at once?`,
          removed: `The query left the loop, but now the data is never loaded. Fetch it in one query.`,
        },
      }[language],
    };
  },

  stillDoesTheJob(file, finding) {
    const reads = databaseReads(file);
    if (reads.length === 0) return false;
    // One joined query can replace all of them.
    if (reads.some((r) => /\b(include|select|with|populate|relations|join)\b/i.test(file.text(r.node)))) return true;
    const models = finding.detail.models!.split(",").filter(Boolean);
    return models.length > 0
      ? models.every((model) => reads.some((r) => r.model === model))
      : reads.length >= Math.min(2, finding.calls.length);
  },

  callsAfterFix(file, finding) {
    return databaseReads(file)
      .filter((r) => r.scope.name === finding.scopeName)
      .map((r) => ({ line: r.node.loc!.start.line, label: label(r), repeats: !!r.loop && !isBatch(r.loop.items) }));
  },
};
