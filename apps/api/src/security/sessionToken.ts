import { createHmac, randomBytes } from "node:crypto";
import { SESSION_AUTH_SCHEME } from "@tmb/shared";
import { errors } from "../errors.js";

/**
 * API session tokens for Mini App clients.
 *
 * Tokens are 256-bit random values, base64url-encoded (43 characters).
 * Only an HMAC-SHA256 digest keyed with SESSION_SECRET is stored, so a leaked
 * database alone cannot be used to call the API. Rotating SESSION_SECRET
 * invalidates every existing session, which is the intended kill switch.
 *
 * Nothing in this module logs or returns the secret.
 */

const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface IssuedSessionToken {
  /** Raw token. Return it to the client once and never store it. */
  readonly token: string;
  /** Digest stored in sessions.token_hash (64 hex characters). */
  readonly tokenHash: string;
}

/** Generates a new random session token. */
export function generateSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** Returns the keyed digest of a token, as stored in sessions.token_hash. */
export function hashSessionToken(token: string, sessionSecret: string): string {
  return createHmac("sha256", sessionSecret).update(token, "utf8").digest("hex");
}

/** Generates a token and its storage digest together. */
export function issueSessionToken(sessionSecret: string): IssuedSessionToken {
  const token = generateSessionToken();
  return {
    token,
    tokenHash: hashSessionToken(token, sessionSecret),
  };
}

/**
 * Extracts the token from an Authorization header of the form "Bearer <token>".
 * Rejects any other scheme, extra parts, or malformed token values.
 * Throws UNAUTHORIZED without echoing the header back.
 */
export function extractBearerToken(authorization: string | undefined): string {
  if (authorization === undefined) {
    throw errors.unauthorized();
  }

  const parts = authorization.trim().split(/\s+/);
  const [scheme, token, ...rest] = parts;

  if (
    scheme === undefined ||
    scheme.toLowerCase() !== SESSION_AUTH_SCHEME.toLowerCase() ||
    token === undefined ||
    rest.length > 0 ||
    !TOKEN_PATTERN.test(token)
  ) {
    throw errors.unauthorized();
  }

  return token;
}
