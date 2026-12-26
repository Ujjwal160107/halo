import { describe, expect, it } from "vitest";
import { checkFix, detect, lessonFor } from "../src/core/registry";

const schema = (lines = "", provider = "postgresql") => `
datasource db {
  provider = "${provider}"
  url      = "postgres://localhost/shop" // not a comment inside the string
}
model Customer {
  id     String  @id
  email  String  @unique
  orders Order[]
}
model Order {
  id         String   @id @default(dbgenerated("{}"))
  customerId String   @db.Uuid
  paid       Boolean
  status     Status
  placedAt   DateTime
  customer   Customer @relation(fields: [customerId], references: [id])
  ${lines}
}
enum Status { OPEN CLOSED }`;
const query = (where: string, call = "prisma.order.findMany") =>
  `export async function history(customerId: string) {\n  return ${call}({ where: ${where}, take: 20 });\n}`;
const indexFindings = (code: string, text?: string) => detect(code, "a.ts", text)!.filter((f) => f.conceptId === "missing-index");
const code = query("{ customerId }");

describe("reports a lookup the schema has no index for", () => {
  it.each([
    ["a foreign key on Postgres", code, schema()],
    ["findFirst through this", query("{ customerId: input.id }", "this.prisma.order.findFirst"), schema()],
    ["a column that is second in an index", code, schema("@@index([placedAt, customerId])")],
    ["an index that is commented out", code, schema("// @@index([customerId])")],
    ["an optional column", code, schema().replace("customerId String ", "customerId String? ")],
  ])("%s", (_, source, text) => {
    expect(indexFindings(source, text)).toMatchObject([{ scopeName: "history", focus: { line: 2 }, detail: { model: "order", column: "customerId" } }]);
  });
});

describe("stays quiet when there is an index", () => {
  it.each([
    ["single", schema("@@index([customerId])")],
    ["leading column", schema("@@index([customerId, placedAt])")],
    ["sorted, named and typed", schema('@@index(name: "x", fields: [customerId(sort: Desc)], type: Hash)')],
    ["split over lines", schema("@@index([\n    customerId,\n    placedAt\n  ])")],
    ["compound unique", schema("@@unique([customerId, placedAt])")],
    ["compound id", schema("@@id([customerId, placedAt])")],
    ["unique column", schema().replace("@db.Uuid", "@db.Uuid @unique")],
    ["foreign key that MySQL indexes", schema("", "mysql")],
    ["spaced unique", schema().replace("@db.Uuid", "@ unique")],
    ["spaced index", schema("@@ index([customerId])")],
    ["spaced MySQL foreign key", schema("", "mysql").replace("fields:", "fields :")],
  ])("%s", (_, text) => {
    expect(indexFindings(code, text)).toEqual([]);
  });
});

describe("stays quiet without enough evidence", () => {
  it.each([
    ["no schema", code, undefined],
    ["unknown model", query("{ customerId }", "prisma.invoice.findMany"), schema()],
    ["unknown column", query("{ shopId: 1 }"), schema()],
    ["boolean", query("{ paid: isPaid }"), schema()],
    ["enum", query("{ status }"), schema()],
    ["relation filter", query("{ customer: owner }"), schema()],
    ["several conditions", query("{ customerId, placedAt }"), schema()],
    ["operators", query("{ customerId: { in: ids } }"), schema()],
    ["spread", query("{ ...filter }"), schema()],
    ["options with a spread", query("{ customerId }, ...page"), schema()],
    ["undefined", query("{ customerId: undefined }"), schema()],
    ["an operator in a variable", "const customerId = { not: me };" + query("{ customerId }").replace("customerId: string", ""), schema()],
    ["Prisma.skip", query("{ customerId: Prisma.skip }"), schema()],
    ["MongoDB", code, schema("", "mongodb")],
    ["a text search index", code, schema("@@fulltext([customerId])")],
    ["a half-saved schema", code, schema().slice(0, schema().indexOf("placedAt"))],
    ["a write", query("{ customerId }", "prisma.order.deleteMany"), schema()],
    ["an array search", "const x = orderDb.order.findFirst((o) => o.customerId);", schema()],
  ])("%s", (_, source, text) => {
    expect(indexFindings(source, text)).toEqual([]);
  });
});

it("teaches in both languages without claiming a measurement", () => {
  const finding = indexFindings(code, schema())[0]!;
  const english = lessonFor(finding, "english");
  expect(english.numeric?.answer).toBe(1000);
  expect(english.explanation.text).toContain("@@index([customerId])");
  expect(english.facts.join(" ")).toContain("did not measure");
  expect(lessonFor(finding, "hinglish").question.speech).toContain("कितनी rows");
  expect(english.challenge).toBeUndefined();
});

describe("a lesson that is open while files change", () => {
  const indexed = schema("@@index([customerId])");
  it.each([
    ["the index is added", code, indexed, "fixed"],
    ["the query is deleted", "export const history = 1;", indexed, "removed"],
    ["the schema is deleted or doubled", code, undefined, "removed"],
    ["the schema is empty", code, "", "removed"],
    ["the schema is half saved", code, indexed.slice(0, indexed.indexOf("@@index")), "removed"],
    ["the model is renamed", code, schema().replace("model Order ", "model Purchase "), "removed"],
    ["the column becomes an enum", code, schema().replace("customerId String", "customerId Status"), "removed"],
    ["the function is renamed", code.replace("history", "past"), schema(), "removed"],
  ])("%s", (_, source, text, result) => {
    expect(checkFix(source, indexFindings(code, schema())[0]!, text)).toBe(result);
  });
});
