import { calleePath, enclosingScope, walk, type Node } from "../ast";
import { buildFinding, same, type Concept, type Finding } from "../concept";

/** Dynamic properties or spreads could replace a condition, so skip those objects. */
function field(object: Node | undefined, name: string): Node | undefined {
  if (object?.type !== "ObjectExpression") return;
  let value: Node | undefined;
  for (const prop of object.properties) {
    if (prop.type !== "ObjectProperty" || prop.computed || prop.key.type !== "Identifier") return;
    if (prop.key.name === name) {
      if (value) return;
      value = prop.value;
    }
  }
  return value;
}

function operation(node: Node | null | undefined, method: string) {
  if (node?.type !== "AwaitExpression" || node.argument.type !== "CallExpression") return;
  const path = calleePath(node.argument);
  if (!path || path.length !== 3 || path[2] !== method) return;
  const options = node.argument.arguments[0];
  const where = field(options, "where");
  const id = field(where, "id");
  if (where?.type !== "ObjectExpression" || id?.type !== "Identifier") return;
  return { target: [path[0], path[1], id.name].join("."), where, stock: field(field(options, "data"), "stock") };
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
    const hi = language === "hinglish";
    return {
      question: hi
        ? { text: "Dono buyers ne stock 1 padha. Dono purani value se 1 ghataayein, toh kitni writes ho sakti hain?", speech: "दोनों buyers ने stock एक पढ़ा। दोनों पुरानी value से एक घटाएँ, तो कितनी writes हो सकती हैं?" }
        : same("Two buyers both read one item in stock. If both subtract one from that snapshot, how many writes can succeed?"),
      picture: { kind: "race" },
      numeric: { answer: 2, close: [1] },
      facts: [
        "Both buyers can read stock 1 before either writes. Both can then write 0, selling one item twice.",
        "An atomic update with stock greater than zero decrements one unit only if available. Confirm only if exactly one row changed.",
      ],
      explanation: hi
        ? { text: "Dono buyers 0 likh sakte hain. Ek hi item do baar bik sakta hai. Stock check aur decrement ek hi update mein karo.", speech: "दोनों buyers शून्य लिख सकते हैं। एक ही item दो बार बिक सकता है। Stock check और decrement एक ही update में करो।" }
        : same("Both buyers can write zero. That can sell one item twice. Check availability and decrement stock in one atomic update."),
      notes: [{ line: finding.focus.line, text: hi ? "Purana stock" : "Stock from an earlier read", strong: true }],
      challenge: hi ? {
        title: "Aakhri item sirf ek buyer ko do.", goal: "Stock positive ho toh hi decrement karo.",
        fixed: "Ab update stock check karta hai.", stillThere: "Abhi bhi purana stock use ho raha hai.",
        removed: "updateMany mein stock > 0 par decrement karo aur count === 1 return karo.",
      } : {
        title: "Sell the last item only once.", goal: "Decrement only when stock is positive.",
        fixed: "The update now checks availability.", stillThere: "The write still uses the earlier stock value.",
        removed: "Use updateMany with stock > 0 and a decrement. Return whether count === 1.",
      },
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
      matched ||= numberIs(field(field(write.where, "stock"), "gt"), 0) && numberIs(field(write.stock, "decrement"), 1);
    });
    return matched;
  },
};
