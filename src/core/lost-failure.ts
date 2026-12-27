import type * as t from "@babel/types";
import { calleePath, isFunction, walk, type Node } from "./ast";

/** Looking at a local file that may not exist. The empty catch is the answer "no". */
const LOOKS_AT_FILE = /^(access|l?stat|readFile|readdir|readlink|realpath)$/;
/** Tidying up. There is nothing left to do when it fails. */
const CLEANS_UP = /^(close|unlink|rm|rmdir|dispose|release|abort|kill|terminate|disconnect)(Sync)?$/;
const WRITES_FILE = /^(write|append)FileSync$/;

/**
 * True when an empty catch hides work the caller was counting on. Most empty catches in published code
 * are fallbacks or cleanup, where teaching "nobody finds out" would be wrong.
 */
export function losesFailure(tryNode: t.TryStatement, parents: readonly Node[]): boolean {
  const around = parents.slice(parents.findLastIndex(isFunction) + 1);
  // Inside a catch or finally, the first result is already on its way to the caller.
  if (around.some((parent, i) => isHandler(parent, around[i + 1] ?? tryNode))) return false;
  let lastWork = -1;
  let returns = false;
  let lastFlag = -1;
  walk(tryNode.block, (node, live) => {
    if (live.some(isFunction)) return;
    if (node.type === "ReturnStatement") returns = true;
    if (setsFlag(node)) lastFlag = node.start!;
    if (isWork(node, live) && !handledInside(node, live)) lastWork = Math.max(lastWork, node.start!);
  });
  if (lastWork < 0 || lastFlag > lastWork) return false;
  // A failure skips the return and reaches code of its own.
  return !(returns && continues(tryNode, around));
}

const isHandler = (parent: Node, child: Node) =>
  parent.type === "CatchClause" || (parent.type === "TryStatement" && parent.finalizer === child);

/** `return true` or `sent = true`: the caller can tell success from failure. */
function setsFlag(node: Node): boolean {
  if (node.type === "ReturnStatement") return !node.argument || node.argument.type === "BooleanLiteral";
  return node.type === "AssignmentExpression" && node.right.type === "BooleanLiteral";
}

/** Something was asked to happen: an awaited call, a stream being read, or a file write. Other calls without `await` are mostly hooks and feature checks. */
function isWork(node: Node, parents: readonly Node[]): boolean {
  if (node.type === "ForOfStatement") return node.await;
  if (node.type !== "CallExpression" || node.callee.type === "Import") return false;
  const name = calleePath(node)?.at(-1) ?? "";
  if (CLEANS_UP.test(name)) return false;
  return parents.at(-1)?.type === "AwaitExpression" ? !LOOKS_AT_FILE.test(name) : WRITES_FILE.test(name);
}

function handledInside(node: Node, parents: readonly Node[]): boolean {
  return parents.some((parent, i) => parent.type === "TryStatement" && !!parent.handler && (parents[i + 1] ?? node) === parent.block);
}

/** True when the function has more to run after this statement. */
function continues(statement: Node, around: readonly Node[]): boolean {
  return around.some((parent, i) => {
    if (/^(For|While|DoWhile)/.test(parent.type)) return true;
    const child = around[i + 1] ?? statement;
    return "body" in parent && Array.isArray(parent.body) && parent.body.at(-1) !== child;
  });
}
