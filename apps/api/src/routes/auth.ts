import type { FastifyInstance, FastifyRequest } from "fastify";
import { CreateSessionRequestSchema, type MeResponse, type SessionResponse } from "@tmb/shared";
import type { AuthenticatedSession, SessionService } from "../auth/sessionService.js";
import { extractBearerToken } from "../security/index.js";

/**
 * Auth routes for Mini App clients.
 *
 *   POST /v1/auth/session  verifies initData and returns a new session token (unauthenticated)
 *   GET  /v1/auth/me       returns the user behind the bearer token
 *   POST /v1/auth/logout   revokes the bearer token
 *
 * Rate limiting for the unauthenticated session route is applied at the server level.
 * Request bodies are validated with zod from @tmb/shared. Validation failures are
 * converted to VALIDATION_FAILED by the global error handler and never echo input values.
 * Nothing here logs initData or tokens.
 */

export interface AuthRouteOptions {
  readonly sessions: SessionService;
}

export interface RequestSession extends AuthenticatedSession {
  /** The raw bearer token that authenticated this request. Never log it. */
  readonly token: string;
}

/**
 * Resolves the bearer token on a request to an active session.
 * Throws UNAUTHORIZED or SESSION_EXPIRED through the shared error model.
 * Other routes that need an authenticated user should call this helper.
 */
export function requireSession(
  request: FastifyRequest,
  sessions: SessionService,
): RequestSession {
  const token = extractBearerToken(request.headers.authorization);
  const session = sessions.authenticate(token);
  return { ...session, token };
}

export function registerAuthRoutes(app: FastifyInstance, options: AuthRouteOptions): void {
  const { sessions } = options;

  app.post("/v1/auth/session", async (request, reply) => {
    const body = CreateSessionRequestSchema.parse(request.body);
    const result: SessionResponse = sessions.createFromInitData(body.initData);

    return reply.code(201).send(result);
  });

  app.get("/v1/auth/me", async (request) => {
    const session = requireSession(request, sessions);
    const result: MeResponse = { user: session.user };

    return result;
  });

  app.post("/v1/auth/logout", async (request, reply) => {
    const session = requireSession(request, sessions);
    sessions.revoke(session.token);

    return reply.code(204).send();
  });
}
