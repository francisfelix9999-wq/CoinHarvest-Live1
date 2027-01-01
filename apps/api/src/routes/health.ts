import type { FastifyInstance } from "fastify";
import { HealthResponseSchema, type HealthResponse } from "@tmb/shared";
import { checkDatabase, type AppDatabase } from "../db/index.js";

/**
 * Health route for apps/api.
 *
 *   GET /health  liveness and database reachability (unauthenticated)
 *
 * Returns 200 with status "ok" when the database answers, and 503 with status
 * "degraded" when it does not, so load balancers and uptime monitors can act on
 * the status code alone. The body contains no configuration, hostnames, paths,
 * or error details. Exclude this route from rate limiting at the server level.
 */

export interface HealthRouteOptions {
  readonly db: AppDatabase;
  /** Application version reported to monitors, for example "0.1.0". */
  readonly version: string;
}

export function registerHealthRoutes(app: FastifyInstance, options: HealthRouteOptions): void {
  const { db, version } = options;

  app.get("/health", async (_request, reply) => {
    const databaseOk = checkDatabase(db);

    const body: HealthResponse = HealthResponseSchema.parse({
      status: databaseOk ? "ok" : "degraded",
      version,
      uptimeSeconds: process.uptime(),
      checks: {
        database: databaseOk ? "ok" : "error",
      },
    });

    return reply.code(databaseOk ? 200 : 503).send(body);
  });
}
