import { createHash } from "node:crypto";

/** Says whether two pieces of code are the same, without storing either. */
export const fingerprint = (text: string): string => createHash("sha256").update(text).digest("base64url").slice(0, 16);
