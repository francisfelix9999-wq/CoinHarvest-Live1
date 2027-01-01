/**
 * Route registration for apps/api.
 * server.ts calls registerRoutes once. New route modules are added here, not in server.ts.
 */

import type { FastifyInstance } from "fastify";
import type { SessionService } from "../auth/sessionService.js";
import { registerAuthRoutes } from "./auth.js";

export { registerAuthRoutes, requireSession } from "./auth.js";
export type { AuthRouteOptions, RequestSession } from "./auth.js";

export interface RouteDependencies {
  readonly sessions: SessionService;
}

/**
 * Registers every versioned API route on the given Fastify instance.
 * Health and rate-limit wiring are registered by the server, not here.
 */
export function registerRoutes(app: FastifyInstance, deps: RouteDependencies): void {
  registerAuthRoutes(app, { sessions: deps.sessions });
}
