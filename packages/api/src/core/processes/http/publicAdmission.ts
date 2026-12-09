import { isIP } from "node:net";
import type express from "express";
import { ipKeyGenerator, rateLimit, type RateLimitInfo } from "express-rate-limit";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";

import { type CheckedManualProcess, createPendingSaves } from "../domain";
import { createLiveAddressKeys } from "./liveAddressKeys";

// Which public process a request is for, and whether it may go now.

type Mode = "self_hosted" | "managed" | "sandbox";

/** Answers NOT_FOUND for a process that is not public in this build, before anything counts. */
export function findPublicProcess(
  processOf: (request: express.Request) => CheckedManualProcess | undefined,
): express.RequestHandler {
  return (request, response, next) => {
    const process = processOf(request);
    if (!process) throw new ApplicationError("NOT_FOUND", "There is no such process.");
    response.locals.process = process;
    next();
  };
}

/**
 * Counts and slots for one router's public requests: `limits()` gives a pair of counts, per address
 * and for every address together, each refusing on its own, both before the body is read so a
 * refused request costs no parsing, each call counting apart; `inSlot` runs a route's work in one
 * of the slots every public process shares, so visitors never hold most of the database's
 * connections.
 */
export function createPublicAdmission(mode: Mode, logger: Logger) {
  const addressKeys = new Map<string, ReturnType<typeof createLiveAddressKeys>>();
  const addressOf = (request: express.Request, response: express.Response) => {
    const processId = processIdOf(response).join("/");
    if (!addressKeys.has(processId)) {
      const keys = createLiveAddressKeys({
        max: MAX_LIVE_ADDRESSES,
        windowMs: WINDOW_MS,
        now: Date.now,
      });
      addressKeys.set(processId, keys);
    }
    return `${processId} ${addressKeys.get(processId)!.keyOf(addressKeyOf(request, mode))}`;
  };
  const slots = createPendingSaves();
  return {
    limits: () => limits(addressOf, logger),
    /**
     * Runs the route's work in a slot: 5 over every public process, 3 for one; UNAVAILABLE when
     * none is free. The slot frees once the work settles, however the request ended.
     */
    inSlot:
      (handler: express.RequestHandler): express.RequestHandler =>
      async (request, response, next) => {
        const processId = processIdOf(response).join("/");
        if (!slots.hold(EVERY_PROCESS, MAX_PUBLIC_WORK)) throw busy();
        if (!slots.hold(processId, MAX_PUBLIC_WORK_PER_PROCESS)) {
          slots.settle(EVERY_PROCESS);
          throw busy();
        }
        try {
          await handler(request, response, next);
        } finally {
          slots.settle(processId);
          slots.settle(EVERY_PROCESS);
        }
      },
  };
}

/** Public requests whose work may go at once over every public process, and for one of them. */
const MAX_PUBLIC_WORK = 5;
const MAX_PUBLIC_WORK_PER_PROCESS = 3;

/** The slots' key for every process together; a process id always holds a slash. */
const EVERY_PROCESS = "*";

/** Most client addresses one process counts apart; more share one count. */
const MAX_LIVE_ADDRESSES = 10_000;

const WINDOW_MS = 60_000;

const busy = () =>
  new ApplicationError("UNAVAILABLE", "Too many requests are going: try again shortly.");

function limits(
  addressOf: (request: express.Request, response: express.Response) => string,
  logger: Logger,
) {
  const limited =
    (count: string): express.RequestHandler =>
    (request, response) => {
      // The window's first refusal only: a flood of refused requests writes no flood of lines.
      const { used, limit } = (request as express.Request & { rateLimit: RateLimitInfo }).rateLimit;
      if (used === limit + 1) {
        logger.info(
          { processId: processIdOf(response).join("/"), count },
          "Public process request rate limited",
        );
      }
      response.status(429).json({
        error: { code: "TOO_MANY_REQUESTS", message: "Too many requests: try again in a minute." },
      });
    };
  return [
    // The address first: one client's refused flood takes nothing from the process's count for others.
    rateLimit({
      windowMs: WINDOW_MS,
      limit: (_request, response) => publicLimitsOf(response).requestsPerAddressPerMinute,
      keyGenerator: addressOf,
      // The address is checked here: the socket's, or the managed ingress's header, never a forwarded one.
      validate: { xForwardedForHeader: false },
      handler: limited("address"),
    }),
    rateLimit({
      windowMs: WINDOW_MS,
      limit: (_request, response) => publicLimitsOf(response).requestsPerProcessPerMinute,
      keyGenerator: (_request, response) => processIdOf(response).join("/"),
      handler: limited("process"),
    }),
  ];
}

/** The key one client's requests count under; IPv6 addresses count per /64, as one network holds them. */
function addressKeyOf(request: express.Request, mode: Mode) {
  // The managed ingress sets this to the client it heard from, replacing any value the client sent.
  const address =
    mode === "managed" ? request.get(MANAGED_CLIENT_ADDRESS) : request.socket.remoteAddress;
  // Without a usable address every such request shares one count, so it cannot dodge the limit.
  return address && isIP(address) ? ipKeyGenerator(address, 64) : UNKNOWN_ADDRESS;
}

/** The header the managed ingress sets to the client's address. */
const MANAGED_CLIENT_ADDRESS = "X-Broccoli-Client-Addr";

const UNKNOWN_ADDRESS = "unknown";

function publicLimitsOf(response: express.Response) {
  return (response.locals.process as CheckedManualProcess).publicLimits;
}

/** The module id and key of the process `findPublicProcess` found. */
export function processIdOf(response: express.Response): [string, string] {
  const { moduleId, key } = response.locals.process as CheckedManualProcess;
  return [moduleId, key];
}
