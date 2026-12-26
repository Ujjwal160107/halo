import type { Statement } from "@babel/types";
import { calleePath, enclosingLoop, isFunction, walk, type Node, type ParsedFile } from "./ast";
import { keyState, type KeyState } from "./idempotency-key";

/** Stripe resources whose `create` starts or moves a payment, and what each one makes. */
const RESOURCES = new Map([
  ["paymentIntents", "payment intent"],
  ["charges", "charge"],
  ["transfers", "transfer"],
]);
const RETRY_HELPER = /^(retry|pRetry|withRetry|backOff)$/;
/** Settings that change how long to wait. Anything else, such as `shouldRetry`, may stop the retry. */
const TIMING = /^(retries|attempts|numOfAttempts|factor|minTimeout|maxTimeout|randomize|delay|startingDelay|maxDelay|timeMultiple|jitter)$/;
const LOG_OR_WAIT = /^(console|log|logger)(\.\w+)?$|^(sleep|delay|wait)$/;

export interface Payment {
  node: Node;
  parents: readonly Node[];
  makes: string;
  /** The code that runs again when the reply is lost. Undefined unless the retry is certain. */
  attempt?: Node;
  key: KeyState;
}

export function payments(file: ParsedFile): Payment[] {
  const found: Payment[] = [];
  walk(file.root, (node, live) => {
    if (node.type !== "CallExpression") return;
    const [method, resource, client] = calleePath(node)?.reverse() ?? [];
    const makes = RESOURCES.get(resource ?? "");
    if (method !== "create" || !makes || !client || !/stripe/i.test(client)) return;
    const parents = [...live];
    const retry = helperAttempt(parents) ?? loopAttempt(node, parents);
    const attempt = retry && alwaysPays(node, parents, retry) ? retry : undefined;
    const { repeat, batch } = repetition(node, parents);
    let key = keyState(node, { parents, repeat: attempt ?? repeat, batch });
    // Safe within the certain retry, but something around it may still run it all again.
    if (key === "stable" && attempt && keyState(node, { parents, repeat, batch }) !== "stable") key = "unknown";
    found.push({ node, parents, makes, attempt, key });
  });
  return found;
}

/** Everything around a payment that may run it more than once, whether or not that is a certain retry. */
function repetition(node: Node, parents: readonly Node[]): { repeat?: Node; batch?: Node } {
  let repeat: Node | undefined;
  let batch: Node | undefined;
  for (let i = parents.length - 1; i > 0; i--) {
    const parent = parents[i]!;
    const call = parents[i - 1]!;
    const loop = enclosingLoop(parents[i + 1] ?? node, parents.slice(0, i + 1));
    if (loop && (loop.node === parent || (isFunction(parent) && loop.node === call))) {
      // `for (const n of [1, 2, 3])` counts attempts. Any other list holds different purchases.
      if (loop.sequential && (!loop.over || loop.over.type === "ArrayExpression")) repeat = parent;
      else batch ??= loop.node;
    } else if (isFunction(parent) && call.type === "CallExpression" && call.callee !== parent) {
      // Any callback may run again. One that clearly retries counts even around another loop.
      if (!repeat || /retry|backoff|attempt/i.test(calleePath(call)?.at(-1) ?? "")) repeat = parent;
    }
  }
  return { repeat, batch };
}

/** False when an attempt can skip the payment, for example because it found the earlier one. */
function alwaysPays(node: Node, parents: readonly Node[], attempt: Node): boolean {
  const inside = parents.slice(parents.indexOf(attempt) + 1);
  if (inside.some((parent) => /^(If|Switch)Statement$|^(Conditional|Logical)Expression$/.test(parent.type))) return false;
  let always = true;
  walk(attempt, (part) => {
    if (/^(Return|Break|Continue|Throw)Statement$/.test(part.type) && part.end! < node.start!) always = false;
  });
  return always;
}

/** `pRetry(() => stripe…)`: the callback, when nothing in it hides the failure from the helper. */
function helperAttempt(parents: readonly Node[]): Node | undefined {
  const at = parents.findLastIndex(isFunction);
  const callback = parents[at];
  const call = parents[at - 1];
  if (!callback || call?.type !== "CallExpression" || call.arguments[0] !== callback) return undefined;
  const path = calleePath(call);
  if (path?.length !== 1 || !RETRY_HELPER.test(path[0]!) || !retriesMoreThanOnce(call.arguments[1])) return undefined;
  if (parents.slice(at).some((parent) => parent.type === "TryStatement")) return undefined;
  const reported = parents.at(-1) === callback || /^(Await|Return)/.test(parents.at(-1)!.type);
  return reported ? callback : undefined;
}

function retriesMoreThanOnce(options: Node | undefined): boolean {
  if (!options) return true;
  if (options.type === "NumericLiteral") return options.value > 1;
  if (options.type !== "ObjectExpression") return false;
  return options.properties.every((p) => {
    if (p.type !== "ObjectProperty" || p.key.type !== "Identifier" || p.value.type !== "NumericLiteral") return false;
    // `retries` counts extra tries. The others count every try.
    const least = p.key.name === "retries" ? 1 : /^(attempts|numOfAttempts)$/.test(p.key.name) ? 2 : 0;
    return TIMING.test(p.key.name) && p.value.value >= least;
  });
}

/** A loop that ends at the first success, and whose catch always goes round again until a counter runs out. */
function loopAttempt(node: Node, parents: readonly Node[]): Node | undefined {
  const loop = enclosingLoop(node, parents);
  // A loop over a list makes a different payment each time.
  if (!loop?.sequential || loop.over) return undefined;
  // Without `await`, a failure never reaches the catch.
  if (parents.at(-1)?.type !== "AwaitExpression") return undefined;
  const [body, attempt, block] = parents.slice(parents.indexOf(loop.node) + 1);
  if (body?.type !== "BlockStatement" || attempt?.type !== "TryStatement" || block !== attempt.block) return undefined;
  if (body.body.at(-1) !== attempt || !attempt.handler || attempt.finalizer) return undefined;
  if (parents.findLast((parent) => parent.type === "TryStatement") !== attempt) return undefined;
  if (!/^(Return|Break)Statement$/.test(attempt.block.body.at(-1)?.type ?? "")) return undefined;
  const counters = new Set<string>();
  walk(loop.node, (part) => void (part.type === "UpdateExpression" && part.argument.type === "Identifier" && counters.add(part.argument.name)));
  return attempt.handler.body.body.every((step) => goesRoundAgain(step, counters)) ? loop.node : undefined;
}

/** Steps known to lead to another attempt. A catch may also filter errors or find the payment, so nothing else counts. */
function goesRoundAgain(step: Statement, counters: Set<string>): boolean {
  if (step.type === "ContinueStatement") return true;
  if (step.type === "IfStatement") {
    const { test, alternate } = step;
    if (alternate || test.type !== "BinaryExpression") return false;
    return [test.left, test.right].some((side) => side.type === "Identifier" && counters.has(side.name));
  }
  if (step.type !== "ExpressionStatement") return false;
  const action = step.expression.type === "AwaitExpression" ? step.expression.argument : step.expression;
  if (action.type === "CallExpression") return LOG_OR_WAIT.test(calleePath(action)?.join(".") ?? "");
  if (action.type === "NewExpression") return action.callee.type === "Identifier" && action.callee.name === "Promise";
  return action.type === "UpdateExpression" || (action.type === "AssignmentExpression" && action.right.type === "Identifier");
}
