import { calleePath, enclosingScope, propertyOf, walk, type Node } from "../ast";
import { buildFinding, everyLanguage, same, type Concept, type Finding } from "../concept";

function operation(node: Node | null | undefined, method: string) {
  if (node?.type !== "AwaitExpression" || node.argument.type !== "CallExpression") return;
  const path = calleePath(node.argument);
  if (!path || path.length !== 3 || path[2] !== method) return;
  const options = node.argument.arguments[0];
  const where = propertyOf(options, "where");
  const id = propertyOf(where, "id");
  if (where?.type !== "ObjectExpression" || id?.type !== "Identifier") return;
  return { target: [path[0], path[1], id.name].join("."), where, stock: propertyOf(propertyOf(options, "data"), "stock") };
}

function member(node: Node, object: string, name: string) {
  return node.type === "MemberExpression" && !node.computed &&
    node.object.type === "Identifier" && node.object.name === object &&
    node.property.type === "Identifier" && node.property.name === name;
}

function numberIs(node: Node | undefined, value: number) {
  return node?.type === "NumericLiteral" && node.value === value;
}

export const raceCondition: Concept = {
  id: "race-condition",
  title: "Race condition",
  scene: "Two buyers go for the last one at the same moment. Name what this code sells: a seat, a ticket, an item. Both calls read stock 1 before either of them writes. Ask how many writes can succeed.",
  giveaway: /\brace\b|over-?s(?:ell|old)|double|twice|दो बार|both succeed/iu,

  detect(file, fileName) {
    const findings: Finding[] = [];
    walk(file.root, (block, parents) => {
      if (block.type !== "BlockStatement") return;
      const reads = new Map<string, string>();
      for (const statement of block.body) {
        if (reads.size) {
          // A reassigned key may point to a different record. Drop uncertain matches.
          walk(statement, node => {
            if (node.type === "AssignmentExpression" || node.type === "UpdateExpression") reads.clear();
          });
        }
        if (statement.type === "VariableDeclaration" && statement.kind === "const") {
          for (const variable of statement.declarations) {
            const read = operation(variable.init, "findUnique");
            if (read && variable.id.type === "Identifier") reads.set(read.target, variable.id.name);
          }
        }
        if (statement.type !== "ExpressionStatement") continue;
        const update = operation(statement.expression, "update");
        // Comparing stock or a version in the WHERE clause can prevent stale writes.
        if (!update || update.where.properties.length !== 1) continue;
        const name = reads.get(update.target);
        const stock = update.stock;
        if (!name || stock?.type !== "BinaryExpression" || stock.operator !== "-" ||
            !member(stock.left, name, "stock") || !numberIs(stock.right, 1)) continue;
        findings.push(buildFinding(file, fileName, enclosingScope(parents), {
          conceptId: this.id, key: update.target, focus: stock, block, calls: [],
          terms: [name, "stock", "race condition", "atomic update"], detail: { target: update.target },
        }));
      }
    });
    return findings;
  },

  lesson(finding, language) {
    return {
      question: everyLanguage({
        hinglish: "Dono buyers ne stock 1 padha. Dono purani value se 1 ghataayein, toh kitni writes ho sakti hain?",
        hindi: {
          text: "दोनों buyers ने stock 1 पढ़ा। दोनों पुरानी value से 1 घटाएँ, तो कितनी writes हो सकती हैं?",
          speech: "दोनों buyers ने stock एक पढ़ा। दोनों पुरानी value से एक घटाएँ, तो कितनी writes हो सकती हैं?",
        },
        english: same("Two buyers both read one item in stock. If both subtract one from that snapshot, how many writes can succeed?"),
      })[language],
      picture: { kind: "race" },
      numeric: { units: ["write", "writes"], answer: 2, close: [] },
      facts: [
        "In this code both writes can succeed, so the answer is 2. Both buyers read stock 1 before either writes, and both then write 0.",
        "Nothing in this code stops or rejects the second write. Both purchases can be confirmed for the same last item. That double booking or oversale means two successful writes, even though the final stock is zero. Only one success would be wrong.",
        "The fix, which this code does not have yet: check the stock and subtract one in a single atomic update, and confirm only if exactly one row changed.",
      ],
      explanation: everyLanguage({
        hinglish: "Dono buyers 0 likh sakte hain. Ek hi item do baar bik sakta hai. Stock check aur decrement ek hi update mein karo.",
        hindi: {
          text: "दोनों buyers 0 लिख सकते हैं। एक ही item दो बार बिक सकता है। Stock check और decrement एक ही update में करो।",
          speech: "दोनों buyers शून्य लिख सकते हैं। एक ही item दो बार बिक सकता है। Stock check और decrement एक ही update में करो।",
        },
        english: same("Both buyers can write zero. That can sell one item twice. Check availability and decrement stock in one atomic update."),
      })[language],
      notes: [{
        line: finding.focus.line,
        text: { hinglish: "Purana stock", hindi: "पुराना stock", english: "Stock from an earlier read" }[language],
        strong: true,
      }],
      challenge: {
        hinglish: {
          title: "Aakhri item sirf ek buyer ko do.", goal: "Stock positive ho toh hi decrement karo.",
          fixed: "Ab update stock check karta hai.", stillThere: "Abhi bhi purana stock use ho raha hai.",
          removed: "updateMany mein stock > 0 par decrement karo aur count === 1 return karo.",
        },
        hindi: {
          title: "आखिरी item सिर्फ़ एक buyer को दो।", goal: "Stock positive हो तो ही decrement करो।",
          fixed: "अब update stock check करता है।", stillThere: "अभी भी पुराना stock use हो रहा है।",
          removed: "updateMany में stock > 0 पर decrement करो और count === 1 return करो।",
        },
        english: {
          title: "Sell the last item only once.", goal: "Decrement only when stock is positive.",
          fixed: "The update now checks availability.", stillThere: "The write still uses the earlier stock value.",
          removed: "Use updateMany with stock > 0 and a decrement. Return whether count === 1.",
        },
      }[language],
    };
  },

  stillDoesTheJob(file, finding) {
    let matched = false;
    walk(file.root, (block, parents) => {
      if (block.type !== "BlockStatement" || block.body.length !== 2) return;
      const scope = enclosingScope(parents);
      if (scope.name !== finding.scopeName || scope.node !== parents.at(-1)) return;
      const last = block.body.at(-1);
      const declaration = block.body.at(-2);
      const result = last?.type === "ReturnStatement" && last.argument;
      if (!result || result.type !== "BinaryExpression" || result.operator !== "===" || !numberIs(result.right, 1)) return;
      if (declaration?.type !== "VariableDeclaration" || declaration.kind !== "const" || declaration.declarations.length !== 1) return;
      const variable = declaration.declarations.at(-1);
      if (!variable || variable.id.type !== "Identifier" || !member(result.left, variable.id.name, "count")) return;
      const write = operation(variable.init, "updateMany");
      if (!write || write.target !== finding.detail.target) return;
      matched ||= numberIs(propertyOf(propertyOf(write.where, "stock"), "gt"), 0) && numberIs(propertyOf(write.stock, "decrement"), 1);
    });
    return matched;
  },
};
