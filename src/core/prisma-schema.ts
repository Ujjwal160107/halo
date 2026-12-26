/** Types whose equality lookups usually narrow a table down. Booleans and enums often do not. */
const SELECTIVE = /^(String|Int|BigInt|Decimal|DateTime)\??$/;

/** Strings go first, so `//` inside a URL is not taken for a comment. */
const withoutComments = (schema: string) =>
  schema.replace(/"(?:\\.|[^"\\\n])*"|\/\/.*|\/\*[\s\S]*?\*\//g, (token) => (token.startsWith('"') ? '""' : " "));

/** `customerId` in `[customerId(sort: Desc), createdAt]`. Only the first column can serve a lookup alone. */
const leadingColumn = (list: string) => /^\s*(\w+)/.exec(list)?.[1];

/** Unknown when the schema does not settle it, for example because it is half saved. */
export type IndexState = "indexed" | "missing" | "unknown";

/** Whether a lookup by `column` alone has an index. `client` is the name used in code: `orderItem` for `model OrderItem`. */
export function indexState(schema: string, client: string, column: string): IndexState {
  const text = withoutComments(schema);
  // `withoutComments` blanks strings, so read the provider from the original.
  const uses = (provider: string) => new RegExp(`provider\\s*=\\s*"${provider}"`).test(schema);
  // The lesson talks about tables and rows.
  if (uses("mongodb")) return "unknown";
  const name = client.charAt(0).toUpperCase() + client.slice(1);
  const models = [...text.matchAll(/^\s*model\s+(\w+)\s*\{([^}]*)\}/gm)].filter((m) => m[1] === name || m[1] === client);
  if (models.length !== 1) return "unknown";
  const body = models[0]![2]!;

  const declaration = body.split("\n").map((line) => line.trim().split(/\s+/)).find(([field]) => field === column);
  if (!declaration || !SELECTIVE.test(declaration[1] ?? "")) return "unknown";
  if (/@\s*(id|unique)\b/.test(declaration.join(" "))) return "indexed";

  const leads = (attribute: string) =>
    [...body.matchAll(new RegExp(`@@\\s*(?:${attribute})\\s*\\([^[]*\\[([^\\]]*)\\]`, "g"))].some((list) => leadingColumn(list[1]!) === column);
  if (leads("id|unique|index")) return "indexed";
  // Serves text search, not equality.
  if (leads("fulltext")) return "unknown";

  // MySQL adds an index to every foreign key by itself.
  const foreignKeys = [...body.matchAll(/@\s*relation\s*\([^)]*\bfields\s*:\s*\[([^\]]*)\]/g)].flatMap((key) => key[1]!.split(","));
  return uses("mysql") && foreignKeys.some((field) => field.trim() === column) ? "indexed" : "missing";
}
