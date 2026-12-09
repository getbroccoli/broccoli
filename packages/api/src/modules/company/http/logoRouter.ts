import express from "express";
import { requireSignedIn } from "@getbroccoli/sdk/security";

import { sendApplicationError } from "../../../core/sendApplicationError";
import { sendFile } from "../../../core/files";
import type { SecurityResolver } from "../../../core/security";
import { type CompanyService, MAX_LOGO_BYTES } from "../app";

/** Where the logo with this file id is served. */
export function logoUrl(fileId: string): string {
  return `/api/company/logo/${fileId}`;
}

/**
 * `PUT /api/company/logo` takes the owner's image as the raw body; `GET
 * /api/company/logo/:fileId` serves it. A new logo is a new file, so the answer of
 * GET is cached for good.
 */
export function logoRouter(
  company: CompanyService,
  resolveSecurity: SecurityResolver,
): express.Router {
  // The session cookie is renewed by GraphQL, which every page calls.
  const signedIn = async (request: express.Request) =>
    requireSignedIn((await resolveSecurity(request.headers)).security);

  return express
    .Router()
    .put(
      "/company/logo",
      // The content decides the format, so any Content-Type is read; larger bodies get 413.
      express.raw({ type: () => true, limit: MAX_LOGO_BYTES }),
      async (request, response) => {
        try {
          // Without a body Express leaves `body` unset; an empty image is refused like any other.
          const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
          const saved = await company.saveLogo(await signedIn(request), bytes);
          response.json({ logoUrl: saved.logoFileId && logoUrl(saved.logoFileId) });
        } catch (error) {
          sendApplicationError(error, response);
        }
      },
    )
    .get("/company/logo/:fileId", async (request, response) => {
      try {
        sendFile(await company.readLogo(await signedIn(request), request.params.fileId), response);
      } catch (error) {
        sendApplicationError(error, response);
      }
    });
}
