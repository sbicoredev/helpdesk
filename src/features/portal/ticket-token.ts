import { createHash } from "node:crypto";

// 32 random bytes in base64url without padding. Anything else cannot be a link
// the database made, so it is refused before a query is spent on it.
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/u;

export const isTicketToken = (value: string) => TOKEN_FORMAT.test(value);

/** What the database stores for a token: the SHA-256 of its text, in hex. */
export const hashTicketToken = (token: string) =>
  createHash("sha256").update(token, "utf8").digest("hex");
