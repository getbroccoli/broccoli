import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { SecretBox } from "@getbroccoli/sdk/module";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import { createManagedInstanceService, AssignmentConflictError } from "../../instance";
import type { Readiness } from "../../readiness";
import type { AuthSource } from "../../auth";
import { InvalidAssignmentError, InvalidTokenError } from "../domain";
import { parseInitClaims } from "../jwt";
import { verifyToken, type TokenCheck } from "../jwt";

const managedInstance = createManagedInstanceService();

const MAX_TOKEN_LENGTH = 8192;
/** Orchestration sends one init and a few retries; the endpoint is reachable from the internet. */
const INIT_ATTEMPTS_PER_MINUTE = 30;

export interface InitRouterOptions {
  transact: Transact;
  /** Init tokens must be addressed to this instance and signed by the accounts service. */
  tokenCheck: TokenCheck;
  readiness: Readiness;
  auth: AuthSource;
  logger: Logger;
  instanceId: string;
  /** Encrypts the instance credential before it is stored. */
  secretBox: SecretBox;
}

/**
 * `POST /api/init`: orchestration assigns this managed instance to a company with a
 * signed request. Repeating the same assignment is harmless, so it keeps no `jti`.
 */
// eslint-disable-next-line broccoli/max-lines-per-function -- a route table; each handler is checked on its own.
export function initRouter({
  transact,
  tokenCheck,
  readiness,
  auth,
  logger,
  instanceId,
  secretBox,
}: InitRouterOptions): Router {
  const router = Router();
  const limit = rateLimit({
    windowMs: 60_000,
    limit: INIT_ATTEMPTS_PER_MINUTE,
    // Without a trusted proxy the socket address counts; a forwarded header is ignored.
    validate: { xForwardedForHeader: false },
  });
  router.post("/api/init", limit, async (request, response) => {
    response.set("Cache-Control", "no-store");
    if ((await readiness.check()) !== "ready") {
      response.status(503).json({ error: "starting" });
      return;
    }
    const token = bearerToken(request.headers.authorization);
    if (!token) {
      response.status(401).json({ error: "invalid_token" });
      return;
    }
    let phase = "verify_token";
    try {
      const payload = await verifyToken(token, tokenCheck);
      const { assignment, instanceCredential } = parseInitClaims(payload);
      phase = "assign_instance";
      const encryptedCredential = secretBox.encrypt(instanceCredential);
      await transact(async (tx) => {
        await managedInstance.assignInstance(
          PrincipalSecurityContext.system(),
          tx,
          assignment,
          encryptedCredential,
        );
        // Strict, after the row lock: the token must still be valid when the assignment commits.
        if (payload.exp! * 1000 <= Date.now()) {
          throw new InvalidTokenError();
        }
      });
      phase = "initialize_auth";
      await auth.current();
      response.json({ initStatus: "ready" });
    } catch (error) {
      const { status, code } = initFailure(error);
      if (status === 503) {
        logger.error(
          {
            instanceId,
            phase,
            outcome: code,
            kind: (error as Error | undefined)?.constructor?.name,
          },
          "Managed initialization failed",
        );
      }
      response.status(status).json({ error: code });
    }
  });
  return router;
}

function bearerToken(header: string | undefined): string | null {
  const token = /^Bearer (\S+)$/.exec(header ?? "")?.[1];
  return token && token.length <= MAX_TOKEN_LENGTH ? token : null;
}

function initFailure(error: unknown): { status: number; code: string } {
  if (error instanceof InvalidTokenError) {
    return { status: 401, code: "invalid_token" };
  }
  if (error instanceof InvalidAssignmentError) {
    return { status: 400, code: "invalid_assignment" };
  }
  if (error instanceof AssignmentConflictError) {
    return { status: 409, code: "assigned_elsewhere" };
  }
  return { status: 503, code: "unavailable" };
}
