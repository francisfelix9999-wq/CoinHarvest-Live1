import {
  ApiErrorSchema,
  CreateSessionRequestSchema,
  ErrorCode,
  MeResponseSchema,
  SESSION_AUTH_HEADER,
  SESSION_AUTH_SCHEME,
  SessionResponseSchema,
  type CreateSessionRequest,
  type MeResponse,
  type SessionResponse,
} from "@tmb/shared";
import { config } from "../config";

/**
 * Typed HTTP client for apps/api.
 *
 * - Request bodies are validated with @tmb/shared schemas before they are sent.
 * - Response bodies are validated with the same schemas before they are returned.
 * - Error bodies are parsed as ApiErrorResponse and surfaced as ApiClientError.
 * - The session token lives in memory only. It is not written to localStorage,
 *   so it is gone on a page reload and never persisted in the browser.
 */

const API_PREFIX = "/v1";
const REQUEST_TIMEOUT_MS = 10_000;

type HttpMethod = "GET" | "POST";

/** Anything with a safeParse method that yields the output type T, such as a zod schema. */
interface Parser<T> {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
}

let sessionToken: string | null = null;

/** Stores the bearer token for authenticated calls. Pass null to clear it. */
export function setSessionToken(token: string | null): void {
  sessionToken = token;
}

export function hasSessionToken(): boolean {
  return sessionToken !== null;
}

export class ApiClientError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;

  constructor(code: ErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

/** Fallback code when the server's error body is missing or malformed. */
function codeForStatus(statusCode: number): ErrorCode {
  switch (statusCode) {
    case 401:
      return ErrorCode.UNAUTHORIZED;
    case 403:
      return ErrorCode.FORBIDDEN;
    case 404:
      return ErrorCode.NOT_FOUND;
    case 429:
      return ErrorCode.RATE_LIMITED;
    default:
      return ErrorCode.INTERNAL_ERROR;
  }
}

async function toApiError(response: Response): Promise<ApiClientError> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = undefined;
  }

  const parsed = ApiErrorSchema.safeParse(payload);
  if (parsed.success) {
    return new ApiClientError(
      parsed.data.error.code,
      response.status,
      parsed.data.error.message,
    );
  }

  return new ApiClientError(
    codeForStatus(response.status),
    response.status,
    `Request failed with HTTP ${response.status}`,
  );
}

/**
 * Performs one request and returns the response if it is successful.
 * Throws ApiClientError for network failures, timeouts, and HTTP error statuses.
 */
async function call(
  method: HttpMethod,
  path: string,
  options: { readonly body?: unknown; readonly authenticated: boolean },
): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (options.authenticated) {
    if (sessionToken === null) {
      throw new ApiClientError(ErrorCode.UNAUTHORIZED, 401, "Sign in required");
    }
    headers[SESSION_AUTH_HEADER] = `${SESSION_AUTH_SCHEME} ${sessionToken}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const init: RequestInit = {
    method,
    headers,
    signal: controller.signal,
    credentials: "omit",
  };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`${config.apiBaseUrl}${API_PREFIX}${path}`, init);
  } catch {
    throw new ApiClientError(ErrorCode.INTERNAL_ERROR, 0, "Network request failed or timed out");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw await toApiError(response);
  }

  return response;
}

/** Reads a successful JSON body and validates it against the expected contract. */
async function readJson<T>(response: Response, parser: Parser<T>): Promise<T> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiClientError(ErrorCode.INTERNAL_ERROR, response.status, "Server returned invalid JSON");
  }

  const result = parser.safeParse(payload);
  if (!result.success) {
    throw new ApiClientError(
      ErrorCode.INTERNAL_ERROR,
      response.status,
      "Server response did not match the expected shape",
    );
  }

  return result.data;
}

/**
 * Exchanges Telegram initData for an API session.
 * The caller decides when to store the returned token with setSessionToken.
 */
async function createSession(input: CreateSessionRequest): Promise<SessionResponse> {
  const parsed = CreateSessionRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new ApiClientError(ErrorCode.VALIDATION_FAILED, 400, "Invalid session request");
  }

  const response = await call("POST", "/auth/session", {
    body: parsed.data,
    authenticated: false,
  });
  return readJson(response, SessionResponseSchema);
}

/** Returns the user behind the current session token. */
async function me(): Promise<MeResponse> {
  const response = await call("GET", "/auth/me", { authenticated: true });
  return readJson(response, MeResponseSchema);
}

/**
 * Revokes the current session on the server, then clears the local token.
 * The local token is cleared even if the request fails, so the client never
 * keeps using a token the user has asked to end.
 */
async function logout(): Promise<void> {
  try {
    await call("POST", "/auth/logout", { authenticated: true });
  } finally {
    setSessionToken(null);
  }
}

export const api = {
  createSession,
  me,
  logout,
} as const;
