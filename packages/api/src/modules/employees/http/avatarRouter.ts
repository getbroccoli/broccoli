import express from "express";
import { requireSignedIn } from "@getbroccoli/sdk/security";

import { sendApplicationError } from "../../../core/sendApplicationError";
import { fromRequestTab } from "../../../core/events";
import { sendFile } from "../../../core/files";
import type { SecurityResolver } from "../../../core/security";
import { type EmployeeAvatarService, type EmployeeReadService, MAX_AVATAR_BYTES } from "../app";

/** Where the avatar in this file is served. */
export function avatarUrl(fileId: string): string {
  return `/api/employees/avatar/${fileId}`;
}

/**
 * `PUT /api/employees/:id/avatar` takes an employee's new avatar as the raw body; `GET
 * /api/employees/avatar/:fileId` serves it. A new avatar is a new file, so the answer of GET is
 * cached for good.
 */
export function avatarRouter(
  employees: EmployeeReadService & EmployeeAvatarService,
  resolveSecurity: SecurityResolver,
): express.Router {
  const signedIn = async (request: express.Request) =>
    requireSignedIn((await resolveSecurity(request.headers)).security);

  return express
    .Router()
    .put(
      "/employees/:id/avatar",
      // The content decides the format, so any Content-Type is read; larger bodies get 413.
      express.raw({ type: () => true, limit: MAX_AVATAR_BYTES }),
      fromRequestTab,
      async (request: express.Request<{ id: string }>, response) => {
        try {
          // Without a body Express leaves `body` unset; an empty image is refused like any other.
          const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
          const { employee } = await employees.saveAvatar(await signedIn(request), {
            id: request.params.id,
            bytes,
          });
          response.json({
            avatarUrl: employee?.avatarFileId ? avatarUrl(employee.avatarFileId) : null,
          });
        } catch (error) {
          sendApplicationError(error, response);
        }
      },
    )
    .get("/employees/avatar/:fileId", async (request, response) => {
      try {
        sendFile(
          await employees.readAvatar(await signedIn(request), request.params.fileId),
          response,
        );
      } catch (error) {
        sendApplicationError(error, response);
      }
    });
}
