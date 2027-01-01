import { ZodError } from "zod";
import type { FastifyError, FastifyInstance } from "fastify";
import { ErrorCode, type ApiErrorResponse } from "@tmb/shared";
import type { AppLogger } from "./logger.js";

/**
 * Error model and HTTP mapping for apps/api.
 * Every error leaves the server as an ApiErrorResponse from @tmb/shared.
 * Messages are safe to show clients: they never include request bodies,
 * initData, tokens, or stack traces. Unexpected errors become INTERNAL_ERROR.
 */

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHORIZED: 401,
  INIT_DATA_INVALID: 401,
  INIT_DATA_EXPIRED: 401,
  SESSION_EXPIRED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

const MAX_VALIDATION_ISSUES_IN_MESSAGE = 5;

/** Application error with a contract code. Throw this from services and routes. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.code = code;
    this.statusCode = STATUS_BY_CODE[code];
  }
}

export const errors = {
  validation: (message: string): AppError => new AppError(ErrorCode.VALIDATION_FAILED, message),
  unauthorized: (message = "Authentication required"): AppError =>
    new AppError(ErrorCode.UNAUTHORIZED, message),
  initDataInvalid: (): AppError =>
    new AppError(ErrorCode.INIT_DATA_INVALID, "Telegram init data is invalid"),
  initDataExpired: (): AppError =>
    new AppError(ErrorCode.INIT_DATA_EXPIRED, "Telegram init data has expired"),
  sessionExpired: (): AppError => new AppError(ErrorCode.SESSION_EXPIRED, "Session has expired"),
  forbidden: (message = "Forbidden"): AppError => new AppError(ErrorCode.FORBIDDEN, message),
  notFound: (message = "Not found"): AppError => new AppError(ErrorCode.NOT_FOUND, message),
  rateLimited: (): AppError =>
    new AppError(ErrorCode.RATE_LIMITED, "Too many requests, please try again later"),
  internal: (message = "Internal server error", cause?: unknown): AppError =>
    new AppError(ErrorCode.INTERNAL_ERROR, message, { cause }),
} as const;

interface ClassifiedError {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly message: string;
}

/** Zod issues are summarized by field path only. Input values are never echoed. */
function summarizeZodIssues(error: ZodError): string {
  const parts = error.issues
    .slice(0, MAX_VALIDATION_ISSUES_IN_MESSAGE)
    .map((issue) => {
      const field = issue.path.length > 0 ? issue.path.join(".") : "(root)";
      return `${field}: ${issue.message}`;
    });

  const remaining = error.issues.length - parts.length;
  if (remaining > 0) {
    parts.push(`and ${remaining} more`);
  }

  return parts.join("; ");
}

function isHttpError(error: unknown): error is FastifyError & { statusCode: number } {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const status = (error as { statusCode?: unknown }).statusCode;
  return typeof status === "number" && status >= 400 && status <= 499;
}

function codeForHttpStatus(statusCode: number): ErrorCode {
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
      return ErrorCode.VALIDATION_FAILED;
  }
}

function classify(error: unknown): ClassifiedError {
  if (error instanceof AppError) {
    return { code: error.code, statusCode: error.statusCode, message: error.message };
  }

  if (error instanceof ZodError) {
    return {
      code: ErrorCode.VALIDATION_FAILED,
      statusCode: STATUS_BY_CODE.VALIDATION_FAILED,
      message: summarizeZodIssues(error),
    };
  }

  // Fastify and its plugins (body parsing, schema validation, rate limit) set statusCode on 4xx errors.
  if (isHttpError(error)) {
    const code = codeForHttpStatus(error.statusCode);
    return {
      code,
      statusCode: error.statusCode,
      message: error.message || "Request could not be processed",
    };
  }

  return {
    code: ErrorCode.INTERNAL_ERROR,
    statusCode: STATUS_BY_CODE.INTERNAL_ERROR,
    message: "Internal server error",
  };
}

/**
 * Converts any thrown value into an HTTP status and a contract-safe body.
 * Pass requestId so clients can quote it when reporting a problem.
 */
export function toErrorResponse(
  error: unknown,
  requestId: string | undefined,
): { statusCode: number; body: ApiErrorResponse } {
  const classified = classify(error);

  return {
    statusCode: classified.statusCode,
    body: {
      error: {
        code: classified.code,
        message: classified.message,
        ...(requestId !== undefined ? { requestId } : {}),
      },
    },
  };
}

/**
 * Installs the global error and 404 handlers on a Fastify instance.
 * Server errors are logged with their stack; client errors are logged as warnings only.
 */
export function registerErrorHandlers(app: FastifyInstance, logger: AppLogger): void {
  app.setErrorHandler((error, request, reply) => {
    const { statusCode, body } = toErrorResponse(error, request.id);

    if (statusCode >= 500) {
      logger.error({ err: error, requestId: request.id }, "request failed");
    } else {
      logger.warn(
        { requestId: request.id, statusCode, code: body.error.code },
        "request rejected",
      );
    }

    reply.status(statusCode).send(body);
  });

  app.setNotFoundHandler((request, reply) => {
    const { statusCode, body } = toErrorResponse(errors.notFound("Route not found"), request.id);
    reply.status(statusCode).send(body);
  });
}
