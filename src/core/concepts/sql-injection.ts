import type * as t from "@babel/types";
import { calleePath, constantValue, enclosingScope, walk, type Node, type ParsedFile } from "../ast";
import { buildFinding, everyLanguage, same, type Concept, type Finding } from "../concept";
import { isConstantName } from "../names";

const RUNS_SQL = /^(query|execute|raw|unsafe|\$queryRawUnsafe|\$executeRawUnsafe)$/;
const LOOKS_LIKE_SQL = /\b(select\b[\s\S]*\bfrom|insert\s+into|update\b[\s\S]*\bset|delete\s+from)\b/i;
const HOSTILE = "' OR '1'='1";
/** One quoted comparison at the end of a single SELECT, with no brackets to contain the OR. The hostile value makes it always true. */
const MATCHES_ALL = /^select\b(?!.*\b(?:union|intersect|except|having)\b)[^;]*\bwhere\b[^();]*[^<>!]=\s*'' OR '1'='1'\s*;?$/i;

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

/** The developer wrote the value, or it is `Number(page)`, which cannot carry SQL. */
function isHarmless(node: Node, parents: readonly Node[]): boolean {
  if (node.type === "CallExpression") return node.callee.type === "Identifier" && /^(Number|parseInt|parseFloat)$/.test(node.callee.name);
  if (node.type !== "Identifier") return false;
  const value = constantValue(parents, node.name);
  return value?.type === "StringLiteral" || value?.type === "NumericLiteral" || (value?.type === "TemplateLiteral" && value.expressions.length === 0);
}

const COMPARED = /([=<>]|[\w)]\s*[+-]|\|\||\b(like|ilike|limit|offset|then|else|between)|\bbetween\s+\S+\s+and)\s*$/i;
/** The first or a later item in brackets, with the word before the bracket. */
const LISTED = /(\w+)[\s,]*\((?:(?!\s*select\b)[^(]*,)?\s*$/i;
/** Brackets after these words hold column names or a piece of SQL. */
const NOT_VALUES = /^(from|join|where|and|or|on|not|exists|as|conflict|over|count|sum|avg|min|max)$/i;

function listBefore(sqlBefore: string): string | undefined {
  if (!/\b(where|values|set)\b/i.test(sqlBefore)) return undefined;
  let open = sqlBefore;
  for (let closed = ""; closed !== open; ) [closed, open] = [open, open.replace(/\([^()]*\)/g, "")];
  const word = LISTED.exec(open)?.[1];
  return word && !NOT_VALUES.test(word) ? word : undefined;
}

/** `ids.map(() => "?")`, which only looks like pasted values. */
function isPlaceholders(node: Node, parents: readonly Node[], file: ParsedFile): boolean {
  const made = (node.type === "Identifier" && constantValue(parents, node.name)) || node;
  return /["'`(]\s*[?$]/.test(file.text(made)) || (node.type === "Identifier" && /placeholder/i.test(node.name));
}

const isOpen = (sqlBefore: string, quote: string) => sqlBefore.split(quote).length % 2 === 0;

/** A table name or a list of placeholders cannot be sent as a parameter, so this lesson would teach the wrong fix. */
function isValue(sqlBefore: string, node: Node, parents: readonly Node[], file: ParsedFile): boolean {
  if (isOpen(sqlBefore, "'") || COMPARED.test(sqlBefore)) return true;
  if (isOpen(sqlBefore, '"')) return COMPARED.test(sqlBefore.slice(0, sqlBefore.lastIndexOf('"')));
  return !!listBefore(sqlBefore) && !isPlaceholders(node, parents, file);
}

export const sqlInjection: Concept = {
  id: "sql-injection",
  title: "SQL injection",
  scene: "Someone types the input, exactly as given, into the box that this function reads. Ask what they get back from the database.",
  giveaway: /inject|(?:every|all(?: the)?|हर|सारी|सभी) rows?|always true|हमेशा true|\bhack|attack/iu,

  detect(file, fileName) {
    const findings: Finding[] = [];
    walk(file.root, (node, parents) => {
      if (!runsSql(node)) return;
      const sql = node.arguments[0];
      const parts = sql && pieces(sql);
      if (!parts) return;
      const textBefore = (i: number) => parts.slice(0, i).map((p) => (typeof p === "string" ? p : "?")).join("");
      const inserted = parts.filter(
        (p, i): p is Node => typeof p !== "string" && !isHarmless(p, parents) && isValue(textBefore(i), p, parents, file),
      );
      const words = parts.filter((p) => typeof p === "string").join(" ");
      if (inserted.length === 0 || !LOOKS_LIKE_SQL.test(words)) return;
      const raised = inserted.find((p) => !isConstantName(p) && !isOpen(textBefore(parts.indexOf(p)), '"'));
      const value = raised ?? inserted[0]!;
      const render = (fill: (p: Node) => string) =>
        parts.map((p) => (typeof p === "string" ? p : fill(p))).join("").replace(/\s+/g, " ").trim();
      const name = file.text(value);
      const after = render((p) => (p === value ? HOSTILE : `{${file.text(p)}}`));
      findings.push(
        buildFinding(file, fileName, enclosingScope(parents), {
          conceptId: this.id,
          key: render(() => "?"),
          focus: sql,
          block: node,
          calls: [],
          // Capitals name something the developer wrote. The example in the lesson does nothing inside double quotes.
          quiet: !raised,
          terms: [name, "query", "parameter", "SQL injection"],
          detail: {
            name,
            before: render((p) => `{${file.text(p)}}`),
            after,
            ...(MATCHES_ALL.test(after) && { matchesAll: "yes" }),
          },
        }),
      );
    });
    return findings;
  },

  lesson(finding, language) {
    const { name, before, after, matchesAll } = finding.detail as { name: string; before: string; after: string; matchesAll?: string };
    // Grading compares answers with the explanation, so it must say what happens and not only why.
    const outcome = (text: string) => (matchesAll ? `${text} ` : "");
    return {
      question: everyLanguage({
        hinglish: `Agar koi ${name} mein ${HOSTILE} likh de, toh database kya karega?`,
        hindi: {
          text: `अगर कोई ${name} में ${HOSTILE} लिख दे, तो database क्या करेगा?`,
          speech: `अगर कोई ${name} में normal value की जगह SQL का टुकड़ा लिख दे, तो database क्या करेगा?`,
        },
        english: same(`What does the database do if someone types ${HOSTILE} into ${name}?`),
      })[language],
      facts: [
        `The value of ${name} is pasted straight into the SQL text.`,
        `If someone types ${HOSTILE}, the SQL becomes: ${after}`,
        `The database cannot tell the developer's SQL from the user's text, so the user can change what the query means.`,
        ...(matchesAll ? ["In this query the condition is then always true, so every row matches. Getting all rows and changing the query's meaning are the same outcome."] : []),
        "Joining the text into the query is only the step before that outcome.",
        `The fix is to send the value separately as a query parameter, so it is always treated as data.`,
      ],
      explanation: everyLanguage({
        hinglish: `${outcome("Har row match ho jaati hai, kyunki condition hamesha true ban jaati hai.")}Database ko pata hi nahi chalta ki kaunsa hissa tumne likha aur kaunsa user ne. User ka text SQL ban jaata hai aur query ka matlab badal deta hai. Ise SQL injection kehte hain.`,
        hindi: same(`${outcome("हर row match हो जाती है, क्योंकि condition हमेशा true बन जाती है।")}Database को पता ही नहीं चलता कि कौनसा हिस्सा तुमने लिखा और कौनसा user ने। User का text SQL बन जाता है और query का मतलब बदल देता है। इसे SQL injection कहते हैं।`),
        english: same(`${outcome("Every row matches, because that makes the condition always true.")}The database cannot tell which part you wrote and which part the user typed. The user's text becomes SQL and changes what the query means. This is called SQL injection.`),
      })[language],
      picture: { kind: "query", caption: name, before, injected: HOSTILE, after },
      notes: [{
        line: finding.focus.line,
        text: { hinglish: "user ka text SQL ban jaata hai", hindi: "user का text SQL बन जाता है", english: "user text becomes SQL" }[language],
        strong: true,
      }],
      challenge: {
        hinglish: {
          title: "Ab tum try karo: value ko SQL se alag bhejo.",
          goal: "Goal: value ko parameter ki tarah bhejo",
          fixed: "Ho gaya! Ab user kuch bhi likhe, woh sirf data rahega.",
          stillThere: "Value abhi bhi SQL text ke andar jud rahi hai. Query mein placeholder rakho aur value alag se do.",
          removed: "Query hi hat gayi. Query rakho, bas value alag se bhejo.",
        },
        hindi: {
          title: "अब तुम try करो: value को SQL से अलग भेजो।",
          goal: "Goal: value एक parameter बने",
          fixed: "हो गया! अब user कुछ भी लिखे, वह सिर्फ़ data रहेगा।",
          stillThere: "Value अभी भी SQL text के अंदर जुड़ रही है। Query में placeholder रखो और value अलग से दो।",
          removed: "Query ही हट गई। Query रखो, बस value अलग से भेजो।",
        },
        english: {
          title: "Your turn: send the value separately from the SQL.",
          goal: "Goal: value as a parameter",
          fixed: "Done! Whatever the user types is now only data.",
          stillThere: "The value is still joined into the SQL text. Put a placeholder in the query and pass the value separately.",
          removed: "The query is gone. Keep it and pass the value separately.",
        },
      }[language],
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
