import { setTimeout as delay } from "node:timers/promises";

import { type RequestHandler, Router } from "express";

import type { Readiness } from "./readiness";

type InitStatus = "waiting" | "ready";

/** As long as the database check may take; a slower read means the database is stuck. */
const INIT_STATUS_TIMEOUT_MS = 2_000;

/**
 * Liveness and readiness probes for orchestrators and load balancers. Neither answers
 * until the migrations are applied and the server listens.
 *
 * - `/healthz` answers 200 while the server listens. Once it has answered, a failing
 *   liveness probe means "restart me"; a startup probe must allow for the migrations.
 * - `/readyz` answers 200 `ready` only after the start finished (custom fields loaded,
 *   jobs started) and while the database responds; otherwise 503 with `starting` (still
 *   finishing) or `unavailable` (finishing failed, or the database is down or stalled). A failing
 *   readiness probe means "send no traffic", without restarting the process. Managed
 *   instances add `initStatus`: `waiting` until their signed init, then `ready`. A
 *   waiting instance is still ready, so orchestration can reach `/api/init`.
 */
export function healthRouter(readiness: Readiness, initStatus?: () => Promise<InitStatus>): Router {
  const router = Router();

  router.get("/healthz", (_request, response) => {
    response.json({ status: "ok" });
  });

  router.get("/readyz", async (_request, response) => {
    const status = await readiness.check();
    if (status !== "ready") {
      response.status(503).json({ status });
      return;
    }
    if (!initStatus) {
      response.json({ status });
      return;
    }
    const assignment = await readInitStatus(initStatus);
    if (!assignment) {
      response.status(503).json({ status: "unavailable" });
      return;
    }
    response.json({ status, initStatus: assignment });
  });

  return router;
}

/** Null when the init status cannot be read in time, like a database that does not answer. */
async function readInitStatus(initStatus: () => Promise<InitStatus>): Promise<InitStatus | null> {
  try {
    return await Promise.race([initStatus(), delay(INIT_STATUS_TIMEOUT_MS, null, { ref: false })]);
  } catch {
    return null;
  }
}

/**
 * Answers 503 until the start finished, for routes that read the migrated database and the loaded
 * custom fields, such as GraphQL and MCP; health and init routes stay reachable.
 */
export function refuseUntilStarted(readiness: Readiness): RequestHandler {
  return (_request, response, next) => {
    if (readiness.started) return next();
    response.status(503).json({
      errors: [{ message: "The server is not ready.", extensions: { code: "UNAVAILABLE" } }],
    });
  };
}
