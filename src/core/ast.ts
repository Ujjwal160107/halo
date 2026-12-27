import { parse } from "@babel/parser";
import type * as t from "@babel/types";

export type Node = t.Node;

export class ParsedFile {
  constructor(
    readonly source: string,
    readonly root: Node,
  ) {}

  text(node: Node): string {
    return this.source.slice(node.start!, node.end!);
  }
}

/** Returns undefined for code that does not parse: agents save half-written files all the time. */
export function parseSource(source: string, fileName: string): ParsedFile | undefined {
  const jsx = !/\.[mc]?ts$/.test(fileName);
  try {
    const root = parse(source, {
      sourceType: "unambiguous",
      allowReturnOutsideFunction: true,
      plugins: jsx ? ["typescript", "jsx"] : ["typescript"],
    });
    return new ParsedFile(source, root);
  } catch {
    return undefined;
  }
}

/** Visits every node depth first. `parents` runs from the file down to the direct parent. */
export function walk(root: Node, visit: (node: Node, parents: readonly Node[]) => void): void {
  const parents: Node[] = [];
  const go = (node: Node) => {
    visit(node, parents);
    parents.push(node);
    for (const [key, value] of Object.entries(node)) {
      if (key === "loc" || key.endsWith("Comments") || key === "comments" || key === "errors") continue;
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child === "object" && typeof child.type === "string") go(child);
      }
    }
    parents.pop();
  };
  go(root);
}

const LOOP_METHODS = new Set(["map", "forEach", "flatMap", "filter", "some", "every"]);

export function isFunction(node: Node): boolean {
  return /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod|ClassPrivateMethod)$/.test(node.type);
}

export interface Loop {
  node: Node;
  /** The list being looped over. Missing for retry and paging loops, which do not go through a list. */
  over?: Node;
  /** True for `for` loops, where an await holds up the next turn. */
  sequential: boolean;
}

/**
 * The nearest loop whose *body* contains the node. A call in the loop's header
 * (`for (const o of await db.order.findMany())`) runs once, so it does not count.
 */
export function enclosingLoop(node: Node, parents: readonly Node[]): Loop | undefined {
  let child = node;
  for (let i = parents.length - 1; i >= 0; i--) {
    const parent = parents[i]!;
    if ("body" in parent && parent.body === child) {
      if (parent.type === "ForOfStatement" || parent.type === "ForInStatement") {
        return { node: parent, over: parent.right, sequential: true };
      }
      if (parent.type === "ForStatement") return { node: parent, over: indexedList(parent), sequential: true };
      if (/^(While|DoWhile)Statement$/.test(parent.type)) return { node: parent, sequential: true };
    }
    if (isFunction(parent)) {
      const call = parents[i - 1];
      const isLoopCallback =
        call?.type === "CallExpression" &&
        call.arguments[0] === parent &&
        call.callee.type === "MemberExpression" &&
        call.callee.property.type === "Identifier" &&
        LOOP_METHODS.has(call.callee.property.name);
      if (!isLoopCallback) return undefined;
      return { node: call, over: (call.callee as t.MemberExpression).object as Node, sequential: false };
    }
    child = parent;
  }
  return undefined;
}

/** `xs` in `for (let i = 0; i < xs.length; i++)`. Steps bigger than one are batches, not single items. */
function indexedList(loop: t.ForStatement): Node | undefined {
  if (loop.update?.type !== "UpdateExpression" || loop.test?.type !== "BinaryExpression") return undefined;
  return [loop.test.left, loop.test.right]
    .filter((side) => side.type === "MemberExpression")
    .find((side) => side.property.type === "Identifier" && side.property.name === "length")?.object;
}

/** True when the loop can end early, so whether a turn runs depends on the turns before it. */
export function stopsEarly(loop: Node): boolean {
  let stops = false;
  walk(loop, (node, parents) => {
    if (node.type !== "ReturnStatement" && node.type !== "BreakStatement") return;
    const inside = parents.slice(1);
    if (inside.some(isFunction)) return;
    const endsSomethingElse =
      node.type === "BreakStatement" && !node.label && inside.some((p) => p.type === "SwitchStatement" || /^(For|While|DoWhile)/.test(p.type));
    stops ||= !endsSomethingElse;
  });
  return stops;
}

export interface Scope {
  node: Node;
  name?: string;
}

/** The nearest named function, or the file when the code is at the top level. */
export function enclosingScope(parents: readonly Node[]): Scope {
  for (let i = parents.length - 1; i >= 0; i--) {
    const node = parents[i]!;
    if (!isFunction(node)) continue;
    const parent = parents[i - 1];
    const id =
      ("id" in node && node.id) ||
      ("key" in node && node.key) ||
      (parent?.type === "VariableDeclarator" && parent.id) ||
      (parent?.type === "ObjectProperty" && parent.key);
    if (id && typeof id === "object" && "type" in id && id.type === "Identifier") {
      return { node, name: id.name };
    }
  }
  return { node: parents[0]! };
}

/** The one function with this name. Undefined when there is none, or more than one to choose from. */
export function functionNamed(file: ParsedFile, name: string): Node | undefined {
  const found: Node[] = [];
  walk(file.root, (node, parents) => {
    if (!isFunction(node)) return;
    const scope = enclosingScope([...parents, node]);
    if (scope.node === node && scope.name === name) found.push(node);
  });
  return found.length === 1 ? found[0] : undefined;
}

/** A value in an object literal. Dynamic keys or spreads could replace it, so those objects return undefined. */
export function propertyOf(object: Node | undefined, name: string): Node | undefined {
  if (object?.type !== "ObjectExpression") return;
  let value: Node | undefined;
  for (const prop of object.properties) {
    if (prop.type !== "ObjectProperty" || prop.computed) return;
    const key = prop.key.type === "Identifier" ? prop.key.name : prop.key.type === "StringLiteral" ? prop.key.value : undefined;
    if (key === name) {
      if (value) return;
      value = prop.value;
    }
  }
  return value;
}

/** `db.customer.findUnique` as ["db", "customer", "findUnique"]; undefined when a link is not a plain name. */
export function calleePath(call: t.CallExpression): string[] | undefined {
  const path: string[] = [];
  let node: Node = call.callee;
  while (node.type === "MemberExpression") {
    if (node.computed || node.property.type !== "Identifier") return undefined;
    path.unshift(node.property.name);
    node = node.object;
  }
  if (node.type === "ThisExpression") return path;
  if (node.type !== "Identifier") return undefined;
  return [node.name, ...path];
}

/**
 * What `const name = ...` holds, seen from a node with these parents. Undefined when the functions around it
 * bind that name more than once, so shadowing cannot mislead.
 */
export function constantValue(parents: readonly Node[], name: string): Node | undefined {
  let bindings = 0;
  let value: Node | undefined;
  /** `owner` is the function a name belongs to. Another function's own names are not visible here. */
  const bind = (pattern: Node | null | undefined, owner: Node | undefined, held?: Node | null) => {
    if (!pattern || !mentions(pattern, name) || (owner && !parents.includes(owner))) return;
    bindings++;
    value = held ?? undefined;
  };
  walk(parents[0]!, (node, above) => {
    const outer = above.findLast(isFunction);
    if (isFunction(node)) for (const param of (node as t.Function).params) bind(param, node);
    if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") bind(node.id, outer);
    if (node.type === "FunctionExpression") bind(node.id, node);
    if (node.type === "CatchClause") bind(node.param, outer);
    if (/^Import\w*Specifier$/.test(node.type)) bind((node as t.ImportSpecifier).local, outer);
    if (node.type !== "VariableDeclarator") return;
    const declaration = above.at(-1) as t.VariableDeclaration;
    bind(node.id, outer, declaration.kind === "const" && node.id.type === "Identifier" ? node.init : undefined);
  });
  return bindings === 1 ? value : undefined;
}

function mentions(pattern: Node, name: string): boolean {
  let found = false;
  walk(pattern, (node) => void (found ||= node.type === "Identifier" && node.name === name));
  return found;
}
