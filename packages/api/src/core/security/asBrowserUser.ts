import type express from "express";
import { requireSignedIn } from "@getbroccoli/sdk/security";

import type { SecurityResolver } from "./requestSecurity";

/** The browser's session, before any query or body is read; a cross-origin page has none. */
export function asBrowserUser(resolveSecurity: SecurityResolver): express.RequestHandler {
  return async (request, response, next) => {
    const { security } = await resolveSecurity(request.headers);
    response.locals.ctx = requireSignedIn(security);
    next();
  };
}
