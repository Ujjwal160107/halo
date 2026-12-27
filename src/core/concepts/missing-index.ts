import { enclosingScope, propertyOf, walk, type Node, type ParsedFile } from "../ast";
import { buildFinding, everyLanguage, same, type Concept, type Finding } from "../concept";
import { databaseRead } from "../database";
import { indexState } from "../prisma-schema";

const ROWS = 1000;

interface Lookup {
  node: Node;
  parents: readonly Node[];
  model: string;
  column: string;
  condition: Node;
}

/** False for `undefined`, `Prisma.skip` and variables that visibly hold an operator such as `{ not: id }`. */
function mayBeExact(file: ParsedFile, value: Node): boolean {
  if (value.type === "MemberExpression") return !(value.object.type === "Identifier" && value.object.name === "Prisma");
  if (value.type !== "Identifier") return true;
  let exact = value.name !== "undefined";
  walk(file.root, (node) => {
    if (node.type !== "VariableDeclarator" || node.id.type !== "Identifier" || node.id.name !== value.name || !node.init) return;
    // Text, so that `{ not: id } as const` counts too.
    if (file.text(node.init).startsWith("{")) exact = false;
  });
  return exact;
}

/** Prisma reads that filter on exactly one column with a plain value. Anything else needs a query planner to judge. */
function lookups(file: ParsedFile): Lookup[] {
  const found: Lookup[] = [];
  walk(file.root, (node, parents) => {
    if (node.type !== "CallExpression") return;
    const read = databaseRead(node);
    if (!read?.model || !/^find(Many|First)$/.test(read.method)) return;
    const where = propertyOf(node.arguments[0], "where");
    if (where?.type !== "ObjectExpression" || where.properties.length !== 1) return;
    const [condition] = where.properties;
    if (condition?.type !== "ObjectProperty" || condition.computed || condition.key.type !== "Identifier") return;
    if (!/^(Identifier|MemberExpression|StringLiteral|NumericLiteral)$/.test(condition.value.type)) return;
    if (!mayBeExact(file, condition.value)) return;
    found.push({ node, parents: [...parents], model: read.model, column: condition.key.name, condition });
  });
  return found;
}

export const missingIndex: Concept = {
  id: "missing-index",
  title: "Missing index",
  scene: "The table has grown to the size in their question and has no index on that column. Someone looks up their own entries. Ask up to how many rows the database may have to check.",
  giveaway: /\bscan|(?:every|हर|सारी|सभी|all(?: the)?)(?: \d+)? rows?|whole table|पूरी table/iu,

  detect(file, fileName, schema) {
    if (!schema) return [];
    const findings: Finding[] = [];
    for (const { node, parents, model, column, condition } of lookups(file)) {
      if (indexState(schema, model, column) !== "missing") continue;
      findings.push(
        buildFinding(file, fileName, enclosingScope(parents), {
          conceptId: this.id,
          key: `${model}.${column}`,
          focus: condition,
          block: node,
          calls: [],
          terms: [model, column, "index", "@@index", "table scan"],
          detail: { model, column },
        }),
      );
    }
    return findings;
  },

  lesson(finding, language) {
    const { model, column } = finding.detail;
    const answer = everyLanguage({
      hinglish: `Index ke bina database ko saari ${ROWS} rows dekhni pad sakti hain.`,
      hindi: same(`Index के बिना database को सारी ${ROWS} rows देखनी पड़ सकती हैं।`),
      english: same(`Without an index the database may check all ${ROWS} rows.`),
    })[language];
    const fix = everyLanguage({
      hinglish: `Schema mein @@index([${column}]) jodo aur migration chalao, toh woh seedha exact matches tak ja sakta hai. Har index writes ko thoda bhaari karta hai, isliye wahi banao jo queries use karti hain.`,
      hindi: {
        text: `Schema में @@index([${column}]) जोड़ो और migration चलाओ, तो वह सीधा exact matches तक जा सकता है। हर index writes को थोड़ा भारी करता है, इसलिए वही बनाओ जो queries use करती हैं।`,
        speech: `Schema में ${column} पर index जोड़ो और migration चलाओ, तो वह सीधा exact matches तक जा सकता है। हर index writes को थोड़ा भारी करता है, इसलिए वही बनाओ जो queries use करती हैं।`,
      },
      english: {
        text: `Add @@index([${column}]) to the model and run a migration, so it can go straight to exact matches. Every index makes writes a little heavier, so add the ones your queries use.`,
        speech: `Add an index on ${column} and run a migration, so it can go straight to exact matches. Every index makes writes a little heavier, so add the ones your queries use.`,
      },
    })[language];
    return {
      question: everyLanguage({
        hinglish: `${model} table mein ${ROWS} rows hain aur ${column} par index nahi hai. Match dhoondhne ke liye database ko zyada se zyada kitni rows dekhni pad sakti hain?`,
        hindi: same(`${model} table में ${ROWS} rows हैं और ${column} पर index नहीं है। Match ढूँढने के लिए database को ज़्यादा से ज़्यादा कितनी rows देखनी पड़ सकती हैं?`),
        english: same(`The ${model} table has ${ROWS} rows and no index on ${column}. Up to how many rows might the database check to find the matches?`),
      })[language],
      facts: [
        `The query filters ${model} by ${column}. The Prisma schema declares no index that starts with ${column}.`,
        `Without a usable index the database may check every row, so the answer is up to ${ROWS} of ${ROWS} rows: every row, the whole table. "Many rows" is less exact than that.`,
        "This is about rows checked, not rows returned. Only matching rows are returned.",
        `Adding @@index([${column}]) to the model lets the database find exact matches directly, once a migration has created it.`,
        "An extra index costs storage and can slow down writes because the database must maintain it. On a small table the database may ignore it.",
        "Halo read the schema and the query. It did not measure this query or look at the live database.",
      ],
      numeric: { units: ["row", "rows", "पंक्ति", "पंक्तियाँ"], answer: ROWS, close: [] },
      explanation: { text: `${answer.text} ${fix.text}`, speech: `${answer.speech} ${fix.speech}` },
      fix: { ...fix, words: /migrat|माइग्रेशन|@@index|writes/iu },
      notes: [{
        line: finding.focus.line,
        text: { hinglish: "schema mein iska index nahi hai", hindi: "schema में इसका index नहीं है", english: "no index for this in the schema" }[language],
        strong: true,
      }],
      // No challenge: the fix belongs in the schema, which the practice copy does not include.
    };
  },

  // The finding also disappears when the schema is deleted or half saved. Only a visible index counts.
  stillDoesTheJob: (file, finding, schema = "") => {
    const { model, column } = finding.detail;
    return indexState(schema, model!, column!) === "indexed" && lookups(file).some((l) => l.model === model && l.column === column);
  },
};
