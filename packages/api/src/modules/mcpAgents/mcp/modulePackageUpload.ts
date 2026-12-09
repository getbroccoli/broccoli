import express from "express";
import { rateLimit } from "express-rate-limit";
import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { AgentSecurityResolver } from "../../../core/agentAccess";
import {
  MAX_PACKAGE_BYTES,
  type ModulePackageService,
  PACKAGE_TOO_LARGE,
  UploadLinkRefused,
} from "../../modulePackages";

/** Reading a package holds its bytes and a worker; more at once wait for a minute. */
const MAX_UPLOADS_IN_FLIGHT = 2;
/** As for MCP calls: room for a few people's agents behind one address. */
const UPLOADS_PER_ADDRESS_PER_MINUTE = 600;

/**
 * `POST /api/module-packages`: an agent's shell uploads one package with the one-time link
 * `sandbox_submit_candidate` gave it. The link, its connection and the person's authority are
 * checked, and a slot taken, before any byte of the body is read; the body is taken exactly as
 * sent, with no content encoding.
 */
export function modulePackageUploadHandlers(
  resolveAgentSecurity: AgentSecurityResolver,
  packages: ModulePackageService,
  logger: Logger,
): (express.RequestHandler | express.ErrorRequestHandler)[] {
  const uploads = { inFlight: 0 };
  return [
    noStore,
    rateLimit({
      windowMs: 60_000,
      limit: UPLOADS_PER_ADDRESS_PER_MINUTE,
      // Without a trusted proxy the socket address counts; a forwarded header is ignored.
      validate: { xForwardedForHeader: false },
    }),
    asTicketAgent(resolveAgentSecurity, packages, logger),
    holdUploadSlot(uploads, logger),
    express.raw({ type: () => true, limit: MAX_PACKAGE_BYTES, inflate: false }),
    storeUpload(packages, logger),
    uploadErrorHandler(logger),
  ];
}

const noStore: express.RequestHandler = (_request, response, next) => {
  response.set("Cache-Control", "no-store");
  next();
};

interface UploadLocals {
  ctx: SecurityContext;
  ticket: NonNullable<Awaited<ReturnType<ModulePackageService["readUploadTicket"]>>>;
  slot: UploadSlot;
}

const LINK_REFUSED = "This upload link has expired or was already used.";

/** Lets the upload through as the agent its ticket names, while that is still its connection. */
function asTicketAgent(
  resolveAgentSecurity: AgentSecurityResolver,
  packages: ModulePackageService,
  logger: Logger,
): express.RequestHandler {
  return async (request, response, next) => {
    const header = request.headers.authorization ?? "";
    const ticket = header.startsWith("Bearer ")
      ? await packages.readUploadTicket(header.slice("Bearer ".length))
      : null;
    const agent = ticket && (await resolveAgentSecurity.ofConnection(ticket));
    if (!ticket || !agent || "refusal" in agent) {
      refuseUpload(response, logger, 401, LINK_REFUSED, "LINK_REFUSED");
      return;
    }
    try {
      packages.authorizeUpload(agent.security);
    } catch (error) {
      if (!(error instanceof ApplicationError)) throw error;
      refuseUpload(response, logger, 403, error.message, error.code);
      return;
    }
    Object.assign(response.locals as UploadLocals, { ctx: agent.security, ticket });
    next();
  };
}

/**
 * Admits at most `MAX_UPLOADS_IN_FLIGHT` uploads, each from here until its response closes and its
 * storing settles, whichever is later; no queue.
 */
function holdUploadSlot(uploads: { inFlight: number }, logger: Logger): express.RequestHandler {
  return (_request, response, next) => {
    // Gone while its link was checked: its "close" has passed, so it takes no slot.
    if (response.closed) return;
    if (uploads.inFlight >= MAX_UPLOADS_IN_FLIGHT) {
      logger.warn("Module package upload busy");
      response
        .status(503)
        .json({ error: "Broccoli is reading other packages; try again in a minute." });
      return;
    }
    uploads.inFlight++;
    (response.locals as UploadLocals).slot = uploadSlot(uploads, response);
    next();
  };
}

/** Runs the storing of an upload whose slot it keeps until that settles. */
interface UploadSlot {
  during<T>(work: () => Promise<T>): Promise<T>;
}

function uploadSlot(uploads: { inFlight: number }, response: express.Response): UploadSlot {
  // The open response holds the slot, and so does storing; the last to finish frees it.
  let holders = 1;
  const leave = () => {
    holders--;
    if (holders === 0) uploads.inFlight--;
  };
  // "close" follows the answer and an aborted request alike.
  response.once("close", leave);
  return {
    async during(work) {
      holders++;
      try {
        return await work();
      } finally {
        leave();
      }
    },
  };
}

function storeUpload(packages: ModulePackageService, logger: Logger): express.RequestHandler {
  return async (request, response) => {
    const { ctx, ticket, slot } = response.locals as UploadLocals;
    // Gone once its body was read: nothing to answer, and its slot is already free.
    if (response.closed) return;
    const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    try {
      const { uploaded, created } = await slot.during(() =>
        packages.storeUpload(ctx, { ticket, bytes }),
      );
      response.status(created ? 201 : 200).json(uploaded);
    } catch (error) {
      if (error instanceof UploadLinkRefused) {
        refuseUpload(response, logger, 401, LINK_REFUSED, "LINK_REFUSED");
        return;
      }
      if (error instanceof ApplicationError) {
        refuseUpload(
          response,
          logger,
          error.code === "FORBIDDEN" ? 403 : 400,
          error.message,
          error.code,
        );
        return;
      }
      throw error;
    }
  };
}

/** Answers the raw parser's refusals; any other failure logs only its name. */
function uploadErrorHandler(logger: Logger): express.ErrorRequestHandler {
  return (error: unknown, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    const type = (error as { type?: unknown }).type;
    if (type === "entity.too.large") {
      refuseUpload(response, logger, 413, PACKAGE_TOO_LARGE, "TOO_LARGE");
      return;
    }
    if (type === "encoding.unsupported") {
      refuseUpload(
        response,
        logger,
        415,
        "Upload the package as it is, without a content encoding.",
        "ENCODED",
      );
      return;
    }
    if (type === "request.aborted") return;
    logger.error({ error: (error as Error).name }, "Module package upload failed");
    response.status(500).json({ error: "Broccoli could not store the package; try again." });
  };
}

function refuseUpload(
  response: express.Response,
  logger: Logger,
  status: 400 | 401 | 403 | 413 | 415,
  message: string,
  reason: string,
): void {
  logger.warn({ reason }, "Module package upload refused");
  response.status(status).json({ error: message });
}
