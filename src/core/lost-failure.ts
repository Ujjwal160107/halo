import type * as t from "@babel/types";
import { isFunction, walk, type Node } from "./ast";

/** Looking at a local file that may not exist. The empty catch is the answer "no". */
const LOOKS_AT_FILE = /^(access|l?stat|readFile|readdir|readlink|realpath)$/;
/** Tidying up. There is nothing left to do when it fails. */
const CLEANS_UP = /^(close|unlink|rm|rmdir|dispose|release|abort|kill|terminate|disconnect)(Sync)?$/;
const WRITES_FILE = /^(write|append)FileSync$/;

/**
 * What an empty catch does to a failure. "lost" hides work the caller was counting on. "seen" means the caller
 * can still tell. Most empty catches in published code are "minor": fallbacks or cleanup.
 */
export function fateOfFailure(tryNode: t.TryStatement, parents: readonly Node[]): "lost" | "seen" | "minor" {
  const around = parents.slice(parents.findLastIndex(isFunction) + 1);
  // Inside a catch or finally, the first result is already on its way to the caller.
  if (around.some((parent, i) => isHandler(parent, around[i + 1] ?? tryNode))) return "seen";
  let lastWork = -1;
  let returns = false;
  let lastFlag = -1;
  walk(tryNode.block, (node, live) => {
    if (live.some(isFunction)) return;
    if (node.type === "ReturnStatement") returns = true;
    if (setsFlag(node)) lastFlag = node.start!;
    if (isWork(node, live) && !handledInside(node, live)) lastWork = Math.max(lastWork, node.start!);
  });
  if (lastWork < 0) return "minor";
  // Without a flag, a failure can still skip the return and reach code of its own.
  return lastFlag > lastWork || (returns && continues(tryNode, around)) ? "seen" : "lost";
}

const isHandler = (parent: Node, child: Node) =>
  parent.type === "CatchClause" || (parent.type === "TryStatement" && parent.finalizer === child);

/** `return true` or `sent = true`: the caller can tell success from failure. */
function setsFlag(node: Node): boolean {
  if (node.type === "ReturnStatement") return node.argument?.type === "BooleanLiteral";
  // `state.loading = false` says the work ended, not that it succeeded.
  return node.type === "AssignmentExpression" && node.left.type === "Identifier" && node.right.type === "BooleanLiteral";
}

/** Something was asked to happen: awaited work, a stream being read, or a file write. Other calls without `await` are mostly hooks and feature checks. */
function isWork(node: Node, parents: readonly Node[]): boolean {
  if (node.type === "ForOfStatement") return node.await;
  if (node.type === "CallExpression" && parents.at(-1)?.type !== "AwaitExpression") return WRITES_FILE.test(calledName(node));
  if (node.type !== "AwaitExpression") return false;
  const { argument } = node;
  if (argument.type !== "CallExpression" && argument.type !== "OptionalCallExpression") return argument.type !== "ImportExpression";
  const name = calledName(argument);
  return argument.callee.type !== "Import" && !CLEANS_UP.test(name) && !LOOKS_AT_FILE.test(name);
}

/** `close` in `server?.close()`. */
function calledName({ callee }: t.CallExpression | t.OptionalCallExpression): string {
  const name = "property" in callee ? callee.property : callee;
  return name.type === "Identifier" ? name.name : "";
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
