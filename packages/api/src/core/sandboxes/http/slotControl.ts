import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import type { Logger } from "@broccoli/sdk";
import { PrincipalSecurityContext } from "@broccoli/sdk/security";

import type { SlotControlService } from "../app";
import { SANDBOX_RUN_FAILURES, type SandboxSlot } from "../domain";
import type { ControlTransport } from "./controlTransport";

/** A state report is a few dozen bytes; anything longer is refused unread. */
const MAX_BODY_BYTES = 1024;

const stateReport = z.discriminatedUnion("state", [
  z.object({ state: z.literal("READY") }),
  z.object({ state: z.literal("FAILED"), failure: z.enum(SANDBOX_RUN_FAILURES) }),
]);

/** A credential that names nothing, the same answer whether it is missing, unknown or revoked. */
class Unauthorized extends Error {}
class BadRequest extends Error {}

/**
 * Live's control server of one slot, with only the /v1 routes, never the main app. Reads the slot
 * credential at each claim; every other route takes a run credential of that slot.
 */
export async function startSlotControl({
  transport,
  control,
  slot,
  readSlotCredential,
  onContact,
  logger,
}: {
  transport: ControlTransport;
  control: SlotControlService;
  slot: SandboxSlot;
  readSlotCredential: () => Promise<string | null>;
  /** Called for every request it accepts, so live knows the slot's runner answers. */
  onContact?: () => void;
  logger?: Logger;
}): Promise<{ close(): Promise<void> }> {
  const system = PrincipalSecurityContext.system();
  const runCredential = (request: IncomingMessage) => {
    const credential = bearerOf(request);
    if (!credential) throw new Unauthorized();
    return credential;
  };
  const known = <T>(value: T | null | false): T => {
    if (!value) throw new Unauthorized();
    return value;
  };

  const routes: Record<string, (request: IncomingMessage) => Promise<unknown>> = {
    "POST /v1/claim": async (request) => {
      const expected = await readSlotCredential();
      const given = bearerOf(request);
      if (!expected || !given || !sameSecret(given, expected)) throw new Unauthorized();
      return { run: await control.claim(system, slot) };
    },
    "GET /v1/run/secrets": async (request) =>
      known(await control.readRunSecrets(system, slot, runCredential(request))),
    "POST /v1/run/state": async (request) => {
      const credential = runCredential(request);
      const report = stateReport.safeParse(await readJson(request));
      if (!report.success) throw new BadRequest();
      known(await control.reportRunState(system, slot, credential, report.data));
      return {};
    },
    "GET /v1/run": async (request) =>
      known(await control.readRunState(system, slot, runCredential(request))),
  };

  return transport.serve((request, response) => {
    const route = `${request.method} ${request.url}`;
    const handle = routes[route];
    if (!handle) {
      reply(response, 404, {});
      return;
    }
    handle(request).then(
      (body) => {
        onContact?.();
        reply(response, 200, body);
      },
      (error: unknown) => {
        if (error instanceof Unauthorized) return reply(response, 401, {});
        if (error instanceof BadRequest) return reply(response, 400, {});
        logger?.error({ route, err: (error as Error).name }, "Sandbox control route failed");
        reply(response, 500, {});
      },
    );
  });
}

function bearerOf(request: IncomingMessage): string | null {
  const header = request.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;
}

/** Compares the SHA-256 of both, so neither the length nor the content leaks through timing. */
function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) throw new BadRequest();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new BadRequest();
  }
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}
