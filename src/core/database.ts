import type * as t from "@babel/types";
import { calleePath, isFunction } from "./ast";

const CLIENT = /^(db|prisma|orm|knex|pool|conn|connection|database|tx|trx|sequelize|entityManager)$/i;
const CLIENT_SUFFIX = /(Repository|Repo|Model|Db|Prisma|Pool)$/;
const READ = /^(find\w*|query|execute|count|aggregate|\$queryRaw\w*)$/;
/** Methods arrays do not have, so `Customer.findById()` is a database model. */
const MODEL_READ = /^(findById|findByPk|findOne|findAll|findOneBy|findUnique)$/;
const WRITE_SQL = /^\s*(insert|update|delete|create|alter|drop|truncate|begin|commit|rollback)\b/i;

export interface DatabaseRead {
  /** `customer` in `db.customer.findUnique`, when the call names one. */
  model?: string;
  method: string;
}

export function databaseRead(call: t.CallExpression): DatabaseRead | undefined {
  const path = calleePath(call);
  if (!path || path.length < 2) return undefined;
  // `userDb.inventory.find((i) => ...)` searches an array already in memory.
  if (call.arguments[0] && isFunction(call.arguments[0])) return undefined;
  if (WRITE_SQL.test(sqlText(call.arguments[0]))) return undefined;
  const method = path.at(-1)!;
  const owners = path.slice(0, -1);
  const last = owners.at(-1)!;
  const isClient = owners.some((name) => CLIENT.test(name) || CLIENT_SUFFIX.test(name));
  const isModel = /^[A-Z]/.test(last) && MODEL_READ.test(method);
  if (!(isClient && READ.test(method)) && !isModel) return undefined;
  return { model: CLIENT.test(last) ? undefined : last, method };
}

/** The start of a query written in place. */
function sqlText(node: t.CallExpression["arguments"][number] | undefined): string {
  if (node?.type === "StringLiteral") return node.value;
  return node?.type === "TemplateLiteral" ? node.quasis[0]!.value.raw : "";
}
