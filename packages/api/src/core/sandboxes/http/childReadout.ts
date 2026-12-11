import express from "express";
import type { Logger } from "@getbroccoli/sdk";
import type { z } from "zod";

import {
  fitMailPage,
  MAX_REVIEW_SIGN_IN_BODY_BYTES,
  type MailPage,
  type MailQuery,
  parseReviewPeopleParams,
  readMailQuery,
  REVIEW_APP_MENU_PATH,
  REVIEW_PEOPLE_PATH,
  REVIEW_SIGN_IN_PATH,
  type ReviewAppMenuPage,
  type ReviewPeoplePage,
  type ReviewPeopleQuery,
  reviewSignInBody,
} from "../domain";
import { readJsonBody } from "../helpers";
import { bearerOf, sameSecret } from "./slotControl";

interface ChildReadoutOptions {
  token: string;
  /** This child's own run's mail. */
  listMail: (query: MailQuery) => Promise<MailPage>;
  listPeople?: (query: ReviewPeopleQuery) => Promise<ReviewPeoplePage>;
  /** This child's app menu paths, which live diffs with its own to choose where a preview opens. */
  appMenu?: () => ReviewAppMenuPage;
  currentUser: (cookie: string) => Promise<string | null>;
  reviewSignIn: (body: z.infer<typeof reviewSignInBody>, headers: Headers) => Promise<Response>;
  runId: string;
  logger: Logger;
}

/**
 * The child's readout routes for its runner. A wrong token gets the same 404 as an unknown path,
 * and the runner validates everything the child sends.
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

type ReviewFailed = (response: express.Response, stage: string) => express.Response;

function mountReview(
  router: express.Router,
  {
    listPeople,
    appMenu,
    currentUser,
    reviewSignIn,
    runId,
    logger,
  }: Omit<ChildReadoutOptions, "token" | "listMail">,
): void {
  const failed: ReviewFailed = (response, stage) => {
    logger.warn({ runId, stage, outcome: "UNAVAILABLE" }, "Sandbox child review failed");
    return response.status(503).json({});
  };
  router.get(REVIEW_APP_MENU_PATH, (_request, response) =>
    appMenu ? response.json(appMenu()) : response.status(404).json({}),
  );
  mountPeoplePage(router, { failed, listPeople, currentUser });
  mountSignInPage(router, { failed, reviewSignIn });
}

function mountPeoplePage(
  router: express.Router,
  {
    failed,
    listPeople,
    currentUser,
  }: Pick<ChildReadoutOptions, "listPeople" | "currentUser"> & { failed: ReviewFailed },
): void {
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
}

function mountSignInPage(
  router: express.Router,
  { failed, reviewSignIn }: Pick<ChildReadoutOptions, "reviewSignIn"> & { failed: ReviewFailed },
): void {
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
const readReviewBody = readJsonBody(MAX_REVIEW_SIGN_IN_BODY_BYTES);
