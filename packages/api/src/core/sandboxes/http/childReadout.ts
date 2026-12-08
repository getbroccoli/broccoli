import express from "express";
import type { Logger } from "@broccoli/sdk";
import type { z } from "zod";

import {
  fitMailPage,
  type MailPage,
  type MailQuery,
  parseReviewPeopleParams,
  readMailQuery,
  REVIEW_PEOPLE_PATH,
  REVIEW_SIGN_IN_PATH,
  type ReviewPeoplePage,
  type ReviewPeopleQuery,
  reviewSignInBody,
} from "../domain";
import { bearerOf, sameSecret } from "./slotControl";

/**
 * The child's readout routes for its runner. The token keeps
 * other loopback callers and browsers off it; a missing or wrong one gets the same 404 as an
 * unknown path, and the runner validates everything the child sends.
 */
export function childReadout({ token, listMail, ...review }: ChildReadoutOptions): express.Router {
  const router = express.Router();
  router.use("/sandbox-readout", (request, response, next) => {
    const given = bearerOf(request);
    if (!given || !sameSecret(given, token)) {
      response.status(404).json({});
      return;
    }
    response.set("Cache-Control", "no-store");
    next();
  });
  mountReview(router, review);
  router.use("/sandbox-readout", (request, response, next) => {
    if (!MAIL_PATH.test(request.path)) {
      response.status(404).json({});
      return;
    }
    const query = readMailQuery(new URLSearchParams(request.url.split("?")[1] ?? ""));
    if (!query || request.method !== "GET") {
      response.status(query ? 404 : 400).json({});
      return;
    }
    listMail(query).then((page) => response.json(fitMailPage(page)), next);
  });
  return router;
}

interface ChildReadoutOptions {
  token: string;
  /** This child's own run's mail. */
  listMail: (query: MailQuery) => Promise<MailPage>;
  listPeople?: (query: ReviewPeopleQuery) => Promise<ReviewPeoplePage>;
  currentUser: (cookie: string) => Promise<string | null>;
  reviewSignIn: (body: z.infer<typeof reviewSignInBody>, headers: Headers) => Promise<Response>;
  runId: string;
  logger: Logger;
}

function mountReview(
  router: express.Router,
  {
    listPeople,
    currentUser,
    reviewSignIn,
    runId,
    logger,
  }: Omit<ChildReadoutOptions, "token" | "listMail">,
): void {
  const failed = (response: express.Response, stage: string) => {
    logger.warn({ runId, stage, outcome: "UNAVAILABLE" }, "Sandbox child review failed");
    return response.status(503).json({});
  };
  router.get(REVIEW_PEOPLE_PATH, async (request, response) => {
    const query = parseReviewPeopleParams(
      new URLSearchParams(request.url.split("?")[1] ?? ""),
      true,
    );
    if (!query.success) return response.status(400).json({});
    if (!listPeople) return response.status(404).json({});
    try {
      const expected = request.headers["x-sandbox-review-subject"];
      const cookie = request.headers.cookie;
      if (
        (expected || cookie) &&
        (!cookie || typeof expected !== "string" || (await currentUser(cookie)) !== expected)
      ) {
        return response.status(401).json({});
      }
      return response.json(await listPeople(query.data));
    } catch {
      return failed(response, "PEOPLE");
    }
  });
  router.post(REVIEW_SIGN_IN_PATH, readReviewBody, async (request, response) => {
    const body = reviewSignInBody.safeParse(request.body);
    if (!body.success) return response.status(400).json({});
    const headers = new Headers();
    if (request.headers.cookie) headers.set("cookie", request.headers.cookie);
    try {
      const result = await reviewSignIn(body.data, headers);
      const reply = await result.text();
      for (const [name, value] of result.headers) response.append(name, value);
      response.status(result.status).send(reply);
    } catch {
      failed(response, "SWITCH");
    }
  });
}

const MAIL_PATH = /^\/v1\/mail\/?$/;
const parseReviewBody = express.json({ limit: "4kb", inflate: false });

function readReviewBody(
  request: express.Request,
  response: express.Response,
  next: express.NextFunction,
) {
  parseReviewBody(request, response, (error?: unknown) => {
    if (error) response.status(400).json({});
    else next();
  });
}
