import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import type { Logger } from "@getbroccoli/sdk";
import { PrincipalSecurityContext } from "@getbroccoli/sdk/security";

import type { SandboxReviewService, SlotControlService } from "../app";
import {
  migrationReceipt,
  RELEASE_IDENTITY,
  reportedMigrations,
  reviewExchangeSchema,
  reviewHandle,
  SANDBOX_RUN_FAILURES,
  SandboxRunnerImageMismatch,
  type SandboxSlot,
} from "../domain";
import type { ControlTransport } from "./controlTransport";

/** A claim can carry the runner's image identity. */
const MAX_BODY_BYTES = 1024;
/** A state report with up to 32 journal counts and a refused package's problems. */
const MAX_STATE_REPORT_BYTES = 16_384;
const STATE_ROUTE = "POST /v1/run/state";
/** A package of the run's build, by its exact digest; any other path under it is unknown. */
const PACKAGE_PATH = /^\/v1\/run\/packages\/(sha256:[0-9a-f]{64})$/;

const claimReport = z.object({ releaseIdentity: z.string().regex(RELEASE_IDENTITY).optional() });
const stateReport = z.discriminatedUnion("state", [
  reportedMigrations.extend({ ...claimReport.shape, state: z.literal("READY") }),
  reportedMigrations.extend({ state: z.literal("FAILED"), failure: z.enum(SANDBOX_RUN_FAILURES) }),
  z.object({ state: z.literal("PACKAGES_CHECKED") }),
]);

/** A credential that names nothing, the same answer whether it is missing, unknown or revoked. */
class Unauthorized extends Error {}
class BadRequest extends Error {}
class NotFound extends Error {}

interface SlotControlOptions {
  transport: Pick<ControlTransport, "serve">;
  control: SlotControlService;
  /** Live's review decisions, served as control routes; tests leave it out. */
  reviews?: SandboxReviewService;
  /** The slot whose runs a claim here takes. */
  slot: SandboxSlot;
  readSlotCredential: () => Promise<string | null>;
  /** Called for every request it answers with success, so live knows the slot's runner calls. */
  onContact?: () => void;
  logger?: Logger;
}

/**
 * Live's control server with only the /v1 routes, never the main app. Reads the slot credential at
 * each claim; every other route takes a run credential.
 */
export async function startSlotControl({
  transport,
  control,
  reviews,
  slot,
  readSlotCredential,
  onContact,
  logger,
}: SlotControlOptions): Promise<{ close(): Promise<void> }> {
  const system = PrincipalSecurityContext.system();
  const known = <T>(value: T | null | false): T => {
    if (!value) throw new Unauthorized();
    return value;
  };

  const routes: Record<string, (request: IncomingMessage, body: Buffer) => Promise<unknown>> = {
    ...(reviews ? reviewRoutes(reviews, slot) : {}),
    "POST /v1/claim": async (request, body) => {
      const expected = await readSlotCredential();
      const given = bearerOf(request);
      if (!expected || !given || !sameSecret(given, expected)) throw new Unauthorized();
      const evidence = claimReport.safeParse(body.length === 0 ? {} : parseJson(body));
      if (!evidence.success) throw new BadRequest();
      return { run: await control.claim(system, slot, evidence.data.releaseIdentity) };
    },
    "GET /v1/run/secrets": async (request) =>
      known(await control.readRunSecrets(system, runCredential(request))),
    "POST /v1/run/migration-witness": async (request, body) => {
      const receipt = migrationReceipt.safeParse(parseJson(body));
      if (!receipt.success) throw new BadRequest();
      known(await control.acknowledgeMigration(system, runCredential(request), receipt.data));
      return {};
    },
    [STATE_ROUTE]: async (request, body) => {
      const credential = runCredential(request);
      const report = stateReport.safeParse(parseJson(body));
      if (!report.success) throw new BadRequest();
      known(await control.reportRunState(system, credential, report.data));
      return {};
    },
    "GET /v1/run": async (request) =>
      known(await control.readRunState(system, runCredential(request))),
  };

  return transport.serve((request, response) => {
    const route = `${request.method} ${request.url}`;
    const digest = request.method === "GET" ? PACKAGE_PATH.exec(request.url ?? "")?.[1] : undefined;
    const handle = digest ? packageRoute(control, digest) : routes[route];
    if (!handle) {
      reply(response, 404, {});
      return;
    }
    const limit = route === STATE_ROUTE ? MAX_STATE_REPORT_BYTES : MAX_BODY_BYTES;
    readBody(request, limit)
      .then((body) => handle(request, body))
      .then(
        (body) => {
          onContact?.();
          reply(response, 200, body);
        },
        (error: unknown) => {
          if (error instanceof Unauthorized) return reply(response, 401, {});
          if (error instanceof BadRequest) return reply(response, 400, {});
          if (error instanceof NotFound) return reply(response, 404, {});
          if (route === "POST /v1/claim" && error instanceof SandboxRunnerImageMismatch)
            return reply(response, 409, {});
          logger?.error({ route, err: (error as Error).name }, "Sandbox control route failed");
          reply(response, 500, {});
        },
      );
  });
}

function reviewRoutes(reviews: SandboxReviewService, slot: SandboxSlot) {
  const system = PrincipalSecurityContext.system();
  const parsedReview = <T>(schema: z.ZodType<T>, body: Buffer): T => {
    const parsed = schema.safeParse(parseJson(body));
    if (!parsed.success) throw new BadRequest();
    return parsed.data;
  };
  return {
    "POST /v1/run/review/check": async (request: IncomingMessage, body: Buffer) => {
      const credential = runCredential(request);
      const { reviewId } = parsedReview(z.strictObject({ reviewId: reviewHandle }), body);
      if (!(await reviews.check(system, { slot, credential, reviewId }))) throw new Unauthorized();
      return {};
    },
    "POST /v1/run/review/exchange": async (request: IncomingMessage, body: Buffer) => {
      const credential = runCredential(request);
      const exchange = parsedReview(reviewExchangeSchema, body);
      const reply = await reviews.exchange(system, { slot, credential, ...exchange });
      if (!reply) throw new Unauthorized();
      return reply;
    },
    "POST /v1/run/review/complete": async (request: IncomingMessage, body: Buffer) => {
      const credential = runCredential(request);
      const completion = parsedReview(
        z.strictObject({
          operationId: reviewHandle,
          disposition: z.enum(["ABANDONED", "RECEIPT"]).optional(),
        }),
        body,
      );
      if (!(await reviews.complete(system, { slot, credential, ...completion }))) {
        throw new Unauthorized();
      }
      return {};
    },
  };
}

/** The run's package bytes; a digest outside its build is unknown, and an ended run is refused. */
function packageRoute(control: SlotControlService, digest: string) {
  return async (request: IncomingMessage) => {
    const read = await control.readRunPackage(
      PrincipalSecurityContext.system(),
      runCredential(request),
      digest,
    );
    if (read.outcome === "NO_LIVE_RUN") throw new Unauthorized();
    if (read.outcome === "NOT_IN_RUN_BUILD") throw new NotFound();
    return read.bytes;
  };
}

function runCredential(request: IncomingMessage): string {
  const credential = bearerOf(request);
  if (!credential) throw new Unauthorized();
  return credential;
}

/** The `Authorization: Bearer` value, if any. */
export function bearerOf(request: IncomingMessage): string | null {
  const header = request.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
}

/** Compares the SHA-256 of both, so neither the length nor the content leaks through timing. */
export function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    length += chunk.length;
    if (length > limit) throw new BadRequest();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new BadRequest();
  }
}

/** A package's bytes as they are; every other answer as JSON. */
function reply(response: ServerResponse, status: number, body: unknown): void {
  if (Buffer.isBuffer(body)) {
    response.writeHead(status, { "content-type": "application/octet-stream" }).end(body);
    return;
  }
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}
