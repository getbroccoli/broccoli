import express from "express";

import { fitMailPage, type MailPage, type MailQuery, readMailQuery } from "../domain";
import { bearerOf, sameSecret } from "./slotControl";

/**
 * The child's mail route for its runner, `GET /sandbox-readout/v1/mail`. The token only keeps
 * other loopback callers and browsers off it; a missing or wrong one gets the same 404 as an
 * unknown path, and the runner validates everything the child sends.
 */
export function childMailReadout({
  token,
  listMail,
}: {
  token: string;
  /** This child's own run's mail. */
  listMail: (query: MailQuery) => Promise<MailPage>;
}): express.Router {
  const router = express.Router();
  router.use("/sandbox-readout", (request, response, next) => {
    const given = bearerOf(request);
    if (!given || !sameSecret(given, token) || !MAIL_PATH.test(request.path)) {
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

const MAIL_PATH = /^\/v1\/mail\/?$/;
