import express from "express";
import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";

import type { DeploymentServer } from "../../auth";
import type { SecurityResolver } from "../../security";
import type { SandboxReviewService } from "../app";
import {
  importMapHash,
  MAX_REVIEW_BODY_BYTES,
  MAX_REVIEW_RETURN_PATH_LENGTH,
  parseReviewPeopleParams,
  policyHeaders,
  REVIEW_DEADLINE_MS,
  reviewHandle,
  reviewTarget,
} from "../domain";
import { readJsonBody, responseDeadline } from "../helpers";

export interface LiveSandboxReviewContext {
  resolveSecurity: SecurityResolver;
  deployment: Pick<DeploymentServer, "trustedPublicOrigin">;
  webShell?: { indexHtml: string };
}

export function liveSandboxReviewRouter(
  reviews: SandboxReviewService,
  context: LiveSandboxReviewContext,
  logger: Logger,
): express.Router {
  const router = express.Router();
  router.use(["/sandbox-review", "/api/sandbox-review"], (_request, response, next) => {
    response.set({
      "Cache-Control": "no-store",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    });
    next();
  });
  router.get("/sandbox-review/:runId", (request, response, next) => {
    if (
      !z.uuid().safeParse(request.params.runId).success ||
      !context.deployment.trustedPublicOrigin ||
      !context.webShell
    ) {
      return response.sendStatus(404);
    }
    for (const [name, value] of policyHeaders(importMapHash(context.webShell.indexHtml)))
      response.set(name, value);
    next();
  });
  router.get("/api/sandbox-review/:runId/people", (request, response) =>
    answer(request, response, "PEOPLE", context, logger, async (security, session) => {
      const query = parseReviewPeopleParams(new URLSearchParams(request.url.split("?")[1] ?? ""));
      return query.success
        ? reviews.readPeople(security, {
            ...session,
            ...query.data,
            signal: responseDeadline(response, REVIEW_DEADLINE_MS),
          })
        : null;
    }),
  );
  router.post(
    "/api/sandbox-review/:runId/confirm",
    readReviewBody,
    confirmReview(reviews, context, logger),
  );
  return router;
}

function confirmReview(
  reviews: SandboxReviewService,
  context: LiveSandboxReviewContext,
  logger: Logger,
): express.RequestHandler {
  return (request, response) =>
    answer(request, response, "CONFIRM", context, logger, async (security, session) => {
      const choice = confirmChoice(request.body);
      return choice.success
        ? reviews.confirm(security, {
            ...session,
            ...choice.data,
            returnPath: choice.data.returnPath ?? "",
          })
        : null;
    });
}

/** A confirm body: the person picked, the view it was picked from, and the page to return to. */
function confirmChoice(body: unknown) {
  return z
    .strictObject({
      targetUserId: reviewTarget,
      revision: reviewHandle,
      returnPath: z.string().max(MAX_REVIEW_RETURN_PATH_LENGTH).optional(),
    })
    .safeParse(body);
}

async function answer(
  request: express.Request,
  response: express.Response,
  stage: "PEOPLE" | "CONFIRM",
  context: LiveSandboxReviewContext,
  logger: Logger,
  operate: (
    security: NonNullable<Awaited<ReturnType<SecurityResolver>>["security"]>,
    session: { runId: string; sessionId: string },
  ) => Promise<unknown>,
) {
  const runId = z.uuid().safeParse(request.params.runId);
  if (!runId.success) return response.status(404).json({});
  try {
    const origin = await context.deployment.trustedPublicOrigin?.(request);
    const local =
      origin &&
      request.headers["sec-fetch-site"] === "same-origin" &&
      (request.method !== "POST" || request.headers.origin === origin);
    if (!local) return response.status(403).json({});
    const { security, browserSessionId, renewedCookies } = await context.resolveSecurity(
      request.headers,
    );
    if (renewedCookies.length) response.append("Set-Cookie", renewedCookies);
    if (!security || !browserSessionId) return response.status(401).json({});
    const result = await operate(security, { runId: runId.data, sessionId: browserSessionId });
    if (!result) return response.status(409).json({});
    return response.json(result);
  } catch (error) {
    if (error instanceof ApplicationError) {
      return response.status(error.code === "UNAVAILABLE" ? 503 : 403).json({});
    }
    logger.warn({ runId: runId.data, stage, outcome: "UNAVAILABLE" }, "Sandbox review unavailable");
    return response.status(503).json({});
  }
}

const readReviewBody = readJsonBody(MAX_REVIEW_BODY_BYTES);
