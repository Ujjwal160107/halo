import type { TryStatement } from "@babel/types";
import type { CodeLine, ErrorPath } from "../../shared/view";
import { enclosingScope, walk, type Node, type ParsedFile } from "../ast";
import { buildFinding, everyLanguage, same, type Concept, type Finding } from "../concept";
import { fateOfFailure } from "../lost-failure";

export const swallowedError: Concept = {
  id: "swallowed-error",
  title: "Swallowed error",
  scene: "Someone does what this function is for, and the outside service refuses or is down. Pick the one failure that fits, such as a declined card for a payment or a mail server that does not answer for an email. Ask what this function tells the code that called it.",
  giveaway: /swallow|silent|चुपचाप|\bcatch\b|\bignore|even though|फिर भी/iu,

  detect(file, fileName) {
    const findings: Finding[] = [];
    let explained = 0;
    walk(file.root, (node, parents) => {
      if (node.type !== "CatchClause" || node.body.body.length > 0) return;
      const tryNode = parents.at(-1)!;
      if (tryNode.type !== "TryStatement") return;
      const fate = fateOfFailure(tryNode, parents.slice(0, -1));
      if (fate === "seen") return;
      // A comment means someone decided this on purpose. It does not handle the error, so it is not a fix either.
      const comment = /\/[/*]/.test(file.text(node.body));
      // Numbered apart, so a comment elsewhere does not change the id of another catch.
      const key = comment ? `comment-${explained++}` : String(findings.length - explained);
      findings.push(
        buildFinding(file, fileName, enclosingScope(parents), {
          conceptId: this.id,
          key,
          focus: node,
          block: tryNode,
          calls: [],
          terms: ["try", "catch", "error", "throw", "log"],
          errorPath: pathOf(file, tryNode, node, parents.at(-2)),
          detail: {},
          quiet: comment || fate === "minor",
        }),
      );
    });
    return findings;
  },

  lesson(finding, language) {
    const name = finding.scopeName ?? { hinglish: "yeh code", hindi: "यह code", english: "this code" }[language];
    return {
      question: everyLanguage({
        hinglish: `Agar try ke andar kuch fail ho jaaye, toh ${name} chalane wale ko kaise pata chalega?`,
        hindi: same(`अगर try के अंदर कुछ fail हो जाए, तो ${name} चलाने वाले को कैसे पता चलेगा?`),
        english: same(`If something inside try fails, how does the caller of ${name} find out?`),
      })[language],
      facts: [
        "The catch block is empty, so any error thrown inside try is discarded.",
        "The answer is that the caller will not know. Seeing apparent success also means the caller is unaware of failure. The catch neither rethrows nor reports the error.",
        "Entering catch is only an intermediate step. Execution continues after catch and can reach a later return.",
        "The fix is to handle the error, report it to the caller, or let it propagate.",
      ],
      explanation: everyLanguage({
        hinglish: `Pata hi nahi chalega. Khaali catch error ko chupchaap nigal leta hai, aur aage ka code aise chalta hai jaise sab theek ho. Bug tab dikhta hai jab bahut der ho chuki hoti hai.`,
        hindi: same(`पता ही नहीं चलेगा। खाली catch error को चुपचाप निगल लेता है, और आगे का code ऐसे चलता है जैसे सब ठीक हो। Bug तब दिखता है जब बहुत देर हो चुकी होती है।`),
        english: same(`They never find out. An empty catch silently throws the error away, and the code after it runs as if all went well. You notice only much later.`),
      })[language],
      picture: finding.errorPath && { kind: "path", ...finding.errorPath },
      notes: [{
        line: finding.focus.line,
        text: { hinglish: "error yahin gayab ho jaata hai", hindi: "error यहीं गायब हो जाता है", english: "error disappears here" }[language],
        strong: true,
      }],
      challenge: {
        hinglish: {
          title: "Ab tum try karo: error ko chhupne mat do.",
          goal: "Goal: caller ko error dikhe",
          fixed: "Ho gaya! Ab kuch toota toh pata chalega.",
          stillThere: "catch abhi bhi khaali hai. Error ko aage throw karo, ya caller ko batao.",
          removed: "Function hi hat gaya. Use wapas lao aur error handle karo.",
        },
        hindi: {
          title: "अब तुम try करो: error को छुपने मत दो।",
          goal: "Goal: fail हो तो दिखे",
          fixed: "हो गया! अब कुछ टूटा तो पता चलेगा।",
          stillThere: "catch अभी भी खाली है। Error को आगे throw करो, या caller को बताओ।",
          removed: "Function ही हट गया। उसे वापस लाओ और error handle करो।",
        },
        english: {
          title: "Your turn: make the failure visible.",
          goal: "Goal: failure is visible",
          fixed: "Done! If something breaks, someone will know.",
          stillThere: "The catch is still empty. Throw the error again, or tell the caller.",
          removed: "The function is gone. Bring it back and handle the error.",
        },
      }[language],
    };
  },

  // Removing try/catch is a fair fix: the error then reaches the caller.
  stillDoesTheJob(file: ParsedFile, finding) {
    return finding.scopeName ? file.source.includes(finding.scopeName) : file.source.trim() !== "";
  },
};

const MAX_CODE = 90;

/** Statements that do nothing when the program reaches them. */
const DEFINES_ONLY = /^(FunctionDeclaration|ClassDeclaration|Import|Export|TS|EmptyStatement)/;
const CAN_FAIL = /^(CallExpression|OptionalCallExpression|NewExpression|AwaitExpression)$/;

/** Undefined when nothing inside `try` clearly fails. */
function pathOf(file: ParsedFile, tryNode: TryStatement, caught: Node, container: Node | undefined): ErrorPath | undefined {
  const fails = firstFailure(tryNode.block.body);
  if (!fails) return undefined;
  const siblings: Node[] = container && "body" in container && Array.isArray(container.body) ? container.body : [];
  // A finally block runs first and may return, so nothing is claimed about what follows it.
  const after = tryNode.finalizer ? undefined : siblings[siblings.indexOf(tryNode) + 1];
  const next = after && !DEFINES_ONLY.test(after.type) ? after : undefined;
  return { fails: codeLine(file, fails), lost: codeLine(file, caught), ...(next && { next: codeLine(file, next) }) };
}

/** Stick to straight-line code. Nested handlers and branches can redirect control flow. */
function firstFailure(statements: TryStatement["block"]["body"]): Node | undefined {
  for (const statement of statements) {
    if (statement.type === "ThrowStatement") return statement;
    if (statement.type === "VariableDeclaration") {
      if (statement.declarations.some(({ init }) => init && CAN_FAIL.test(init.type))) return statement;
    } else if (statement.type === "ExpressionStatement") {
      if (CAN_FAIL.test(statement.expression.type)) return statement;
    } else if (statement.type === "ReturnStatement") {
      return statement.argument && CAN_FAIL.test(statement.argument.type) ? statement : undefined;
    } else if (!DEFINES_ONLY.test(statement.type)) return undefined;
  }
}

function codeLine(file: ParsedFile, node: Node): CodeLine {
  const code = file.text(node).replace(/\s*\n\s*/g, " ");
  return { line: node.loc!.start.line, code: code.length > MAX_CODE ? `${code.slice(0, MAX_CODE)}…` : code };
}
