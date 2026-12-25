import type * as t from "@babel/types";
import { calleePath, enclosingScope, walk, type Node, type ParsedFile } from "../ast";
import { buildFinding, type Concept, type Finding } from "../concept";
import { same } from "./n-plus-one";

const RUNS_SQL = /^(query|execute|raw|unsafe|\$queryRawUnsafe|\$executeRawUnsafe)$/;
const LOOKS_LIKE_SQL = /\b(select\b[\s\S]*\bfrom|insert\s+into|update\b[\s\S]*\bset|delete\s+from)\b/i;
const HOSTILE = "' OR '1'='1";

function runsSql(node: Node): node is t.CallExpression {
  if (node.type !== "CallExpression") return false;
  const path = calleePath(node);
  return !!path && path.length > 1 && RUNS_SQL.test(path.at(-1)!);
}

/** SQL as alternating text and inserted values, whether built with `${}` or with +. */
function pieces(node: Node): (string | Node)[] | undefined {
  if (node.type === "StringLiteral") return [node.value];
  if (node.type === "TemplateLiteral") {
    return node.quasis.flatMap((quasi, i) => [quasi.value.cooked ?? "", ...(node.expressions[i] ? [node.expressions[i]!] : [])]);
  }
  if (node.type === "BinaryExpression" && node.operator === "+") {
    const left = pieces(node.left) ?? [node.left];
    const right = pieces(node.right) ?? [node.right];
    return [...left, ...right];
  }
  return undefined;
}

/** `${TABLE}` is a constant the developer wrote, not something a user typed. */
const isConstant = (node: Node) => node.type === "Identifier" && /^[A-Z][A-Z0-9_]*$/.test(node.name);

export const sqlInjection: Concept = {
  id: "sql-injection",
  title: "SQL injection",

  detect(file, fileName) {
    const findings: Finding[] = [];
    walk(file.root, (node, parents) => {
      if (!runsSql(node)) return;
      const sql = node.arguments[0];
      const parts = sql && pieces(sql);
      if (!parts) return;
      const inserted = parts.filter((p): p is Node => typeof p !== "string" && !isConstant(p));
      const words = parts.filter((p) => typeof p === "string").join(" ");
      if (inserted.length === 0 || !LOOKS_LIKE_SQL.test(words)) return;
      const value = inserted[0]!;
      const render = (fill: (p: Node) => string) =>
        parts.map((p) => (typeof p === "string" ? p : fill(p))).join("").replace(/\s+/g, " ").trim();
      const name = file.text(value);
      findings.push(
        buildFinding(file, fileName, enclosingScope(parents), {
          conceptId: this.id,
          key: render(() => "?"),
          focus: sql,
          block: node,
          calls: [],
          terms: [name, "query", "parameter", "SQL injection"],
          detail: {
            name,
            before: render((p) => `{${file.text(p)}}`),
            after: render((p) => (p === value ? HOSTILE : `{${file.text(p)}}`)),
          },
        }),
      );
    });
    return findings;
  },

  lesson(finding, language) {
    const { name, before, after } = finding.detail as { name: string; before: string; after: string };
    const hinglish = language === "hinglish";
    return {
      question: hinglish
        ? {
            text: `Agar koi ${name} mein ${HOSTILE} likh de, toh database kya karega?`,
            speech: `अगर कोई ${name} में normal value की जगह SQL का टुकड़ा लिख दे, तो database क्या करेगा?`,
          }
        : same(`What does the database do if someone types ${HOSTILE} into ${name}?`),
      facts: [
        `The value of ${name} is pasted straight into the SQL text.`,
        `If someone types ${HOSTILE}, the SQL becomes: ${after}`,
        `The database cannot tell the developer's SQL from the user's text, so the user can change what the query means. In a WHERE clause this can match rows it never should.`,
        `The fix is to send the value separately as a query parameter, so it is always treated as data.`,
      ],
      explanation: hinglish
        ? {
            text: `Database ko pata hi nahi chalta ki kaunsa hissa tumne likha aur kaunsa user ne. User ka text SQL ban jaata hai aur query ka matlab badal deta hai. Ise SQL injection kehte hain.`,
            speech: `Database को पता ही नहीं चलता कि कौनसा हिस्सा तुमने लिखा और कौनसा user ने। User का text SQL बन जाता है और query का मतलब बदल देता है। इसे SQL injection कहते हैं।`,
          }
        : same(`The database cannot tell which part you wrote and which part the user typed. The user's text becomes SQL and changes what the query means. This is called SQL injection.`),
      picture: { kind: "query", caption: name, before, injected: HOSTILE, after },
      notes: [{ line: finding.focus.line, text: "user text becomes SQL", strong: true }],
      challenge: hinglish
        ? {
            title: "Ab tum try karo: value ko SQL se alag bhejo.",
            goal: "Goal: value as a parameter",
            fixed: "Ho gaya! Ab user kuch bhi likhe, woh sirf data rahega.",
            stillThere: "Value abhi bhi SQL text ke andar jud rahi hai. Query mein placeholder rakho aur value alag se do.",
            removed: "Query hi hat gayi. Query rakho, bas value alag se bhejo.",
          }
        : {
            title: "Your turn: send the value separately from the SQL.",
            goal: "Goal: value as a parameter",
            fixed: "Done! Whatever the user types is now only data.",
            stillThere: "The value is still joined into the SQL text. Put a placeholder in the query and pass the value separately.",
            removed: "The query is gone. Keep it and pass the value separately.",
          },
    };
  },

  stillDoesTheJob(file: ParsedFile) {
    let runs = false;
    walk(file.root, (node) => {
      // Tagged templates such as sql`...${email}` send values as parameters.
      runs ||= runsSql(node) || node.type === "TaggedTemplateExpression";
    });
    return runs;
  },
};
