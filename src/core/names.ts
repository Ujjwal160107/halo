import type { Node } from "./ast";

/** A readable name for what a loop runs over: `orders`, or "items" when the code gives no name. */
export function pluralName(node: Node | undefined): string {
  if (node?.type === "Identifier") return node.name;
  if (node?.type === "MemberExpression" && node.property.type === "Identifier") return node.property.name;
  return "items";
}

export function singular(plural: string): string {
  if (/ies$/i.test(plural)) return plural.slice(0, -3) + "y";
  if (/(ss|us|is)$/i.test(plural) || !/s$/i.test(plural)) return plural;
  return plural.slice(0, -1);
}

/** Batched loops are the fix, not the problem. */
export function isBatch(name: string): boolean {
  return /(chunk|batch|page)/i.test(name);
}

/** `RACKETS` or `TABLE`: written by the developer, so it neither grows with data nor comes from a user. */
export function isConstantName(node: Node | undefined): boolean {
  return node?.type === "Identifier" && /^[A-Z][A-Z0-9_]*$/.test(node.name);
}

/** A list written in the code never grows. */
export const isFixedList = (node: Node | undefined): boolean => node?.type === "ArrayExpression" || isConstantName(node);
