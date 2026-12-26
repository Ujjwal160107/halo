import type { CallExpression, ObjectExpression } from "@babel/types";
import { calleePath, isFunction, propertyOf, walk, type Node } from "./ast";

/** Calls that return something new every time. */
const FRESH = /^((.+\.)?(randomUUID|uuid(v[147])?|v[147]|nanoid|ulid|createId)|Date\.now|Math\.random)$/;

/**
 * What a retry sends as its idempotency key:
 * missing: none. changing: a new one per attempt. shared: the same for every purchase.
 * stable: one per purchase. unknown: the code does not settle it.
 */
export type KeyState = "missing" | "changing" | "shared" | "stable" | "unknown";

/** Where the payment is, which decides what its names refer to. */
interface Place {
  parents: readonly Node[];
  /** The loop or callback that may send the same payment again. */
  repeat?: Node;
  /** The list loop that makes one payment per item. */
  batch?: Node;
}

/** `call` creates a payment and takes its options second. */
export function keyState(call: CallExpression, place: Place): KeyState {
  if (call.arguments.some((argument) => argument.type === "SpreadElement")) return "unknown";
  const second = call.arguments[1];
  if (!second) return "missing";
  const options = withoutType(second);
  if (options.type === "ObjectExpression") return keyInside(options, place);
  if (options.type !== "Identifier" || !onlyPassedAsOptions(options.name, place)) return "unknown";
  const binding = bindingOf(options.name, place);
  const init = binding?.init && withoutType(binding.init);
  if (!binding || init?.type !== "ObjectExpression") return "unknown";
  return keptState(keyInside(init, place), binding.runs);
}

function keyInside(options: ObjectExpression, place: Place): KeyState {
  const key = propertyOf(options, "idempotencyKey");
  if (key) return stateOf(key, place);
  const readable = options.properties.every((p) => p.type === "ObjectProperty" && !p.computed);
  return readable ? "missing" : "unknown";
}

/** Any other use, such as `options.idempotencyKey = …` or `Object.assign(options, …)`, may change what is in it. */
function onlyPassedAsOptions(name: string, { parents }: Place): boolean {
  let only = true;
  walk(parents[0]!, (node, above) => {
    if (node.type !== "Identifier" || node.name !== name) return;
    const parent = above.at(-1)!;
    const isDeclaration = parent.type === "VariableDeclarator" && parent.id === node;
    const isOptions = parent.type === "CallExpression" && parent.arguments[1] === node && calleePath(parent)?.at(-1) === "create";
    if (!isDeclaration && !isOptions) only = false;
  });
  return only;
}

/** The state of a value that was worked out where its variable was declared, then kept. */
function keptState(first: KeyState, runs: Binding["runs"]): KeyState {
  if (runs === "per attempt" || first === "missing") return first;
  if (runs === "once") return first === "unknown" ? "unknown" : "shared";
  // Worked out before the first attempt, so a random or unreadable value still stays the same.
  return first === "shared" ? "shared" : "stable";
}

function withoutType(node: Node): Node {
  return node.type === "TSAsExpression" || node.type === "TSSatisfiesExpression" || node.type === "TSNonNullExpression" ? withoutType(node.expression) : node;
}

function stateOf(wrapped: Node, place: Place, depth = 0): KeyState {
  // `let a = a + 1` refers to itself.
  if (depth > 8) return "unknown";
  const node = withoutType(wrapped);
  const next = (part: Node) => stateOf(part, place, depth + 1);
  switch (node.type) {
    case "NullLiteral":
      return "missing";
    case "StringLiteral":
    case "NumericLiteral":
      return "shared";
    case "TemplateLiteral":
      return joined(node.expressions.map(next));
    case "BinaryExpression":
      return node.operator === "+" ? joined([next(node.left), next(node.right)]) : "unknown";
    case "AssignmentExpression":
      // `(key ??= randomUUID())` keeps the first value, which the variable's own state covers.
      return node.operator === "??=" && node.left.type === "Identifier" ? next(node.left) : "unknown";
    case "CallExpression": {
      const path = calleePath(node)?.join(".") ?? "";
      // `uuid(order.id)` may be the project's own, and give the same answer for the same order.
      if (FRESH.test(path)) return node.arguments.length > 0 && /uuid|createId/.test(path) ? "unknown" : "changing";
      if (path === "String" && node.arguments.length === 1) return next(node.arguments[0]!);
      const { callee } = node;
      const text = callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier" && callee.property.name === "toString";
      return text && node.arguments.length === 0 ? next(callee.object) : "unknown";
    }
    case "MemberExpression": {
      const root = rootOf(node);
      const binding = root === undefined ? undefined : bindingOf(root, place);
      return binding?.runs === "per purchase" && binding.writes.length === 0 && !changesPropertyOf(root!, place) ? "stable" : "unknown";
    }
    case "Identifier":
      return node.name === "undefined" ? "missing" : variableState(node.name, place, next);
    default:
      return "unknown";
  }
}

/** `order` in `order.customer.id`. */
function rootOf(node: Node): string | undefined {
  let root = node;
  while (root.type === "MemberExpression" && !root.computed) root = root.object;
  return root.type === "Identifier" ? root.name : undefined;
}

const writtenBy = (node: Node): Node | undefined =>
  node.type === "UpdateExpression" ? node.argument : node.type === "AssignmentExpression" ? node.left : undefined;

function changesPropertyOf(name: string, { repeat }: Place): boolean {
  let changes = false;
  if (repeat) {
    walk(repeat, (node) => {
      const target = writtenBy(node);
      if (target?.type === "MemberExpression" && rootOf(target) === name) changes = true;
    });
  }
  return changes;
}

/** One changing part makes the whole text change. One part per purchase is enough to tell purchases apart. */
function joined(parts: KeyState[]): KeyState {
  if (parts.includes("changing")) return "changing";
  if (parts.includes("unknown") || parts.includes("missing")) return "unknown";
  return parts.includes("stable") ? "stable" : "shared";
}

function variableState(name: string, place: Place, next: (node: Node) => KeyState): KeyState {
  const binding = bindingOf(name, place);
  if (!binding) return "unknown";
  const { init, runs, writes } = binding;
  if (runs === "per attempt") return init && writes.length === 0 ? next(init) : "unknown";
  if (writes.length > 0) {
    if (writes.every((write) => write.type === "AssignmentExpression" && write.operator === "??=")) return runs === "once" ? "shared" : "stable";
    const changes = writes.some((write) => {
      if (write.type === "UpdateExpression") return true;
      if (write.type !== "AssignmentExpression") return false;
      return /^[-+*]=$/.test(write.operator) || (write.operator === "=" && next(write.right) === "changing");
    });
    return changes ? "changing" : "unknown";
  }
  return keptState(init ? next(init) : "unknown", runs);
}

interface Binding {
  /** Missing for parameters, destructuring, `let key;` and variables set again before the first attempt. */
  init?: Node;
  /** `once` is at module level or before a list loop: the same value for every purchase. */
  runs: "once" | "per purchase" | "per attempt";
  /** Changes that every attempt makes. */
  writes: Node[];
}

/** The innermost declaration of a name that the payment can see. */
function bindingOf(name: string, { parents, repeat, batch }: Place): Binding | undefined {
  let best = -1;
  let init: Node | undefined;
  const declares = (node: Node) => {
    let found = false;
    walk(node, (part) => void (found ||= part.type === "Identifier" && part.name === name));
    return found;
  };
  const consider = (container: Node | undefined, value: Node | undefined) => {
    const depth = container ? parents.indexOf(container) : -1;
    if (depth > best) [best, init] = [depth, value];
  };
  walk(parents[0]!, (node, above) => {
    if (isFunction(node) && "params" in node && node.params.some(declares)) consider(node, undefined);
    if (node.type !== "VariableDeclarator" || !declares(node.id)) return;
    const outer = above.at(-2);
    consider(outer?.type === "ExportNamedDeclaration" ? above.at(-3) : outer, node.id.type === "Identifier" ? (node.init ?? undefined) : undefined);
  });
  if (best < 0) return undefined;

  const start = repeat ? parents.indexOf(repeat) : Infinity;
  // Callback parameters and `for…of` variables are new each time. The variables of a plain `for` are declared once.
  const perAttempt = best > start || (best === start && repeat!.type !== "ForStatement");
  const perPurchase = best >= (batch ? parents.indexOf(batch) : 0) && parents.slice(0, best + 1).some(isFunction);
  const writes: Node[] = [];
  let conditional = false;
  walk(parents[0]!, (node, above) => {
    const target = writtenBy(node);
    if (target?.type !== "Identifier" || target.name !== name) return;
    const inAttempt = repeat ? above.indexOf(repeat) : -1;
    // Set before the first attempt, so what it was declared with no longer matters.
    if (inAttempt < 0) init = undefined;
    else if (above.slice(inAttempt).some((parent) => /^(If|Switch)Statement$|^(Conditional|Logical)Expression$/.test(parent.type))) conditional = true;
    else writes.push(node);
  });
  // `if (!key) key = randomUUID()` keeps the first value, but other conditions may not.
  if (conditional) return undefined;
  return { init, writes, runs: perAttempt ? "per attempt" : perPurchase ? "per purchase" : "once" };
}
