import { createHash, randomBytes } from "node:crypto";
import express from "express";
import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { PrincipalSecurityContext, type SecurityContext } from "@getbroccoli/sdk/security";

import { sendFile, type StoredFile } from "../../files";
import type { ManualProcessService, OpenedScreenRun } from "../app";
import {
  type CheckedManualProcess,
  MAX_PUBLIC_REQUEST_BYTES,
  PUBLIC_RESULT_LIMITS,
} from "../domain";
import { createPublicAdmission, findPublicProcess, processIdOf } from "./publicAdmission";

export interface PublicProcessRouterDependencies {
  manualProcesses: ManualProcessService;
  /** The build's manual processes as startup checked them; only the public ones answer here. */
  processes: readonly CheckedManualProcess[];
  /** Where the client's address comes from: the socket self-hosted, the managed ingress's header managed. */
  mode: "self_hosted" | "managed" | "sandbox";
  logger: Logger;
  /** The company's name and current logo, which frame a public page; nothing else of it shows. */
  company: {
    frame(): Promise<{ name: string | null; logoFileId: string | null }>;
    /** The current logo's file; null for any other file id. */
    readLogo(fileId: string): Promise<StoredFile | null>;
  };
}

/**
 * The routes of public processes, for visitors who do not sign in: `POST
 * /api/public-processes/:moduleId/:processKey/screen-runs` opens a screen run and hands the
 * visitor a secret token and the company's name and logo, which `…/logo/:fileId` serves; and
 * `…/screen-runs/:screenRunId/results` takes the token back with a result. Each
 * process counts requests per address and in all, and refuses a filled honeypot. A public link
 * `GET /f/:moduleId/:processKey` gets the frame policy its process allows, then the web app.
 */
export function publicProcessRouter(dependencies: PublicProcessRouterDependencies): express.Router {
  const { company, logger } = dependencies;
  const byId = new Map(
    dependencies.processes
      .filter(({ visibility }) => visibility.includes("public"))
      .map((process) => [`${process.moduleId}/${process.key}`, process]),
  );
  const processOf = (request: express.Request) =>
    byId.get(`${String(request.params.moduleId)}/${String(request.params.processKey)}`);
  const { limits, inSlot } = createPublicAdmission(dependencies.mode, logger);
  // Starting and sending share one count; the logo, which every start's page reads, has its own.
  const sends = [...limits(), express.json({ limit: MAX_PUBLIC_REQUEST_BYTES })];
  const api = express
    .Router({ mergeParams: true })
    .use(findPublicProcess(processOf))
    .post("/screen-runs", ...sends, inSlot(openScreenRun(dependencies)))
    .get(
      "/logo/:fileId",
      ...limits(),
      inSlot(async (request, response) => {
        sendFile(await company.readLogo(String(request.params.fileId)), response);
      }),
    )
    .post("/screen-runs/:screenRunId/results", ...sends, inSlot(giveResult(dependencies)));
  return (
    express
      .Router()
      // No site frames an `/f` page, but a public process's link its module lets embed.
      .use("/f", (_request, response, next) => {
        response.set("Content-Security-Policy", "frame-ancestors 'none'");
        next();
      })
      .get("/f/:moduleId/:processKey", (request, response, next) => {
        const origins = processOf(request)?.embedFrom ?? [];
        if (origins.length > 0) {
          response.set("Content-Security-Policy", `frame-ancestors ${origins.join(" ")}`);
        }
        next();
      })
      .use("/api/public-processes/:moduleId/:processKey", api)
      // On the prefix, without the ids: a link whose ids do not decode fails before its route does.
      .use("/api/public-processes", publicErrorHandler(logger))
      .use("/f", unknownLink)
  );
}

/** Opens a screen run for a new visitor, with their token and the company's frame. */
function openScreenRun({
  manualProcesses,
  company,
}: PublicProcessRouterDependencies): express.RequestHandler {
  return async (request, response) => {
    const visitorToken = randomBytes(TOKEN_BYTES).toString("base64url");
    const ctx = visitorOf(response, visitorToken);
    const [moduleId, processKey] = processIdOf(response);
    const { screenRun } = await manualProcesses.startScreenRun(ctx, {
      moduleId,
      processKey,
      recordId: null,
    });
    const { name, logoFileId } = await company.frame();
    // The signed-in logo route stays closed to visitors: the link serves the current logo itself.
    const logoUrl =
      logoFileId &&
      `/api/public-processes/${encodeURIComponent(moduleId)}/${encodeURIComponent(processKey)}/logo/${encodeURIComponent(logoFileId)}`;
    response
      .status(201)
      // A public process's pages have no assignee, so its first page always opens here.
      .json({ visitorToken, screenRun: screenRunOf(screenRun!), company: { name, logoUrl } });
  };
}

/** Gives the visitor's open visit a result; a filled honeypot or a missing token is refused. */
function giveResult({
  manualProcesses,
  logger,
}: PublicProcessRouterDependencies): express.RequestHandler {
  return async (request, response) => {
    const body = resultSchema.safeParse(request.body);
    if (!body.success) throw new ApplicationError("INVALID_INPUT", "The form could not be sent.");
    const { visitorToken, website, ...given } = body.data;
    if (website) {
      logger.info({ processId: processIdOf(response).join("/") }, "Public result refused as spam");
      throw new ApplicationError("INVALID_INPUT", "The form could not be sent.");
    }
    if (visitorToken === undefined) {
      throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
    }
    const moved = await manualProcesses.submitScreenRunResult(visitorOf(response, visitorToken), {
      ...given,
      screenRunId: String(request.params.screenRunId),
    });
    response.json({
      screenRun: moved.screenRun && screenRunOf(moved.screenRun),
      endedScreenRunId: moved.endedScreenRunId,
    });
  };
}

/** Bytes of a visitor's secret token: guessing one is out of reach. */
const TOKEN_BYTES = 32;

/** What a visitor's result request holds; `website` is the honeypot, which people leave empty. */
const resultSchema = z.object({
  visitorToken: z.string().min(1).max(PUBLIC_RESULT_LIMITS.visitorToken).optional(),
  visit: z.number().int().positive(),
  result: z.string().min(1).max(PUBLIC_RESULT_LIMITS.result),
  state: z.unknown(),
  website: z.string().max(PUBLIC_RESULT_LIMITS.website).optional(),
});

/**
 * The visitor whose secret token this is, of the request's process: their id is the token's hash,
 * so it is the same on every request and the stored id gives nobody the token.
 */
function visitorOf(response: express.Response, visitorToken: string): SecurityContext {
  const visitorId = createHash("sha256").update(visitorToken).digest("base64url");
  return PrincipalSecurityContext.publicVisitor({
    visitorId,
    processId: processIdOf(response).join("/"),
  });
}

function screenRunOf({ id, page }: OpenedScreenRun) {
  const { visit, stepKey, title, specJson, stateJson } = page;
  return { id, page: { visit, stepKey, title, spec: specJson, state: stateJson } };
}

/** A link whose ids do not decode names no process: not found, ended here, as a later route would decode them again. */
const unknownLink: express.ErrorRequestHandler = (error, _request, response, next) => {
  if (!(error instanceof URIError)) {
    next(error);
    return;
  }
  response.sendStatus(404);
};

/**
 * Answers a public request's failure as `{ error: { code, message } }`; anything unexpected
 * answers `INTERNAL` and is logged by its kind alone, as a visitor's values may be in its message.
 */
function publicErrorHandler(logger: Logger): express.ErrorRequestHandler {
  // Express tells an error handler by its four parameters, so `next` stays though it is unused.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return (error, request, response, next) => {
    // Ids that do not decode name no process; Express's own answer would print them.
    if (error instanceof URIError)
      error = new ApplicationError("NOT_FOUND", "There is no such process.");
    if (error instanceof ApplicationError) {
      response.status(HTTP_STATUS_OF[error.code]).json({
        error: { code: error.code, message: error.message },
      });
      return;
    }
    const body = BODY_ERRORS[(error as { type?: string } | undefined)?.type ?? ""];
    if (body) {
      response.status(body.status).json({ error: { code: body.code, message: body.message } });
      return;
    }
    logger.error(
      {
        route: (request.route as { path?: string } | undefined)?.path,
        kind: (error as Error | undefined)?.constructor?.name,
      },
      "A public process request failed",
    );
    response.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong." } });
  };
}

/** A visitor is refused nothing they could see exists: a refusal reads as not found. */
const HTTP_STATUS_OF = {
  UNAUTHENTICATED: 404,
  FORBIDDEN: 404,
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNAVAILABLE: 503,
} as const;

/** body-parser's error types for a body it would not read. */
const BODY_ERRORS: Record<string, { status: number; code: string; message: string }> = {
  "entity.too.large": { status: 413, code: "TOO_LARGE", message: "The form is too long." },
  "entity.parse.failed": {
    status: 400,
    code: "INVALID_INPUT",
    message: "The form could not be sent.",
  },
  "charset.unsupported": {
    status: 415,
    code: "UNSUPPORTED_MEDIA_TYPE",
    message: "The form could not be sent.",
  },
  "encoding.unsupported": {
    status: 400,
    code: "INVALID_INPUT",
    message: "The form could not be sent.",
  },
};
