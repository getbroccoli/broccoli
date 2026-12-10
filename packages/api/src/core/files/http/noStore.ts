import type express from "express";

/** Every answer about a file, upload or refusal, is never cached. */
export const noStore: express.RequestHandler = (_request, response, next) => {
  response.set("Cache-Control", "no-store");
  next();
};
