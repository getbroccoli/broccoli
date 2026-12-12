import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";

import {
  admitsReviewRequest,
  MAX_REVIEW_BODY_BYTES,
  parseReviewPeopleParams,
  REFUSAL_LOG_INTERVAL_MS,
  REVIEW_BOOTSTRAP_PATH,
  REVIEW_DEADLINE_MS,
  reviewHandle,
  reviewTarget,
  type ReviewPeoplePage,
} from "../domain";
import { REVIEW_BOOTSTRAP_CSP, REVIEW_BOOTSTRAP_HTML } from "./reviewBootstrap";
import { readChildReviewPeople, ReviewSessionRefused } from "./reviewChild";
import { reviewCookies } from "./reviewCookies";
import {
  type Binding,
  createReviewExchange,
  type CurrentBinding,
  type ReviewDependencies,
  ReviewRefused,
} from "./reviewExchange";
import { responseDeadline } from "../helpers";

export interface BrowserReview {
  /** True when the parent reserved this resource, whether served or refused. */
  route(request: IncomingMessage, response: ServerResponse): boolean;
  ordinarySignIn(cookie: string): string;
}

export function createBrowserReview(dependencies: ReviewDependencies): BrowserReview {
  const { run, logger, serving, child } = dependencies;
  const cookies = reviewCookies(run);
  const bindings = new Map<string, Binding>();
  const exchange = createReviewExchange(dependencies, bindings, cookies);
  const reportError = reviewErrors(run, logger);
  return {
    route(request, response) {
      const path = request.url ?? "";
      if (path === REVIEW_BOOTSTRAP_PATH && request.method === "GET") {
        response
          .writeHead(200, {
            ...SECURITY_HEADERS,
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy": REVIEW_BOOTSTRAP_CSP,
          })
          .end(REVIEW_BOOTSTRAP_HTML);
        return true;
      }
      if (!REVIEW_PATH.test(path)) return false;
      const deadlineAt = Date.now() + REVIEW_DEADLINE_MS;
      const deadline =
        request.method === "GET"
          ? responseDeadline(response, REVIEW_DEADLINE_MS, serving)
          : AbortSignal.any([serving, AbortSignal.timeout(REVIEW_DEADLINE_MS)]);
      const presented = cookies.read(request.headers.cookie ?? "");
      const binding = presented && bindings.get(presented.digest);
      const current =
        binding && binding.fingerprint === presented.fingerprint && binding.expiresAt > Date.now()
          ? {
              ...presented,
              binding,
              isCurrent: () =>
                bindings.get(presented.digest) === binding && binding.expiresAt > Date.now(),
            }
          : null;
      void respond({
        request,
        response,
        run,
        current,
        deadline,
        deadlineAt,
        exchange,
        child,
        labelUnavailable: () =>
          logger.debug(
            { runId: run.runId, sandboxId: run.sandboxId, outcome: "LABEL_UNAVAILABLE" },
            "Sandbox review label unavailable",
          ),
      }).catch((error: unknown) => reportError(response, error));
      return true;
    },
    ordinarySignIn(header) {
      const previous = cookies.read(header);
      if (previous) bindings.delete(previous.digest);
      return cookies.expire();
    },
  };
}

function reviewErrors(run: ReviewDependencies["run"], logger: ReviewDependencies["logger"]) {
  let lastRefusal = -Infinity;
  return (response: ServerResponse, error: unknown) => {
    const status =
      error instanceof ReviewRefused
        ? error.status
        : error instanceof ReviewSessionRefused
          ? 401
          : 503;
    if (Date.now() - lastRefusal >= REFUSAL_LOG_INTERVAL_MS) {
      lastRefusal = Date.now();
      logger.warn(
        {
          runId: run.runId,
          sandboxId: run.sandboxId,
          stage: "BROWSER_REVIEW",
          outcome: status < 500 ? "REFUSED" : "UNAVAILABLE",
        },
        "Sandbox review request did not finish",
      );
    }
    send(response, status);
  };
}

interface ReviewRequest {
  request: IncomingMessage;
  response: ServerResponse;
  run: ReviewDependencies["run"];
  current: CurrentBinding | null;
  deadline: AbortSignal;
  deadlineAt: number;
  exchange: ReturnType<typeof createReviewExchange>;
  child: ReviewDependencies["child"];
  labelUnavailable: () => void;
}

async function respond(input: ReviewRequest) {
  const { request, response, run, current, deadline, exchange } = input;
  if (!admitsReviewRequest(run, request.headers)) throw new ReviewRefused(403);
  const [path, query] = (request.url ?? "").split("?", 2);
  if (request.method === "GET" && path === "/api/sandbox-review" && query === undefined) {
    return send(response, 200, await readStatus(input));
  }
  if (request.method === "GET" && path === "/api/sandbox-review/people") {
    if (run.candidate) throw new ReviewRefused(404);
    if (!current) throw new ReviewRefused(401);
    return send(response, 200, await readDemoPeople(input, current, query));
  }
  if (request.method !== "POST" || query !== undefined) throw new ReviewRefused(404);
  const origin = requestOrigin(request, run.origin);
  const swap = {
    current,
    deadline,
    deadlineAt: input.deadlineAt,
    cookie: request.headers.cookie ?? "",
    connected: () => !response.destroyed,
  };
  if (path === "/api/sandbox-review/redeem") {
    const body = await readBody(request, z.strictObject({ handoff: reviewHandle }), deadline);
    const swapped = await exchange.swap(
      {
        kind: "HANDOFF",
        ...body,
        boundReviewId:
          current && !current.binding.retirementOnly ? current.binding.reviewId : undefined,
      },
      swap,
      origin,
    );
    return send(response, 200, { returnPath: swapped.returnPath ?? null }, swapped.cookies);
  }
  if (path === "/api/sandbox-review/switch" && !run.candidate && current) {
    const body = await readBody(request, z.strictObject({ targetUserId: reviewTarget }), deadline);
    if (body.targetUserId === current.binding.userId) {
      await readStatus(input);
      return send(response, 204);
    }
    const swapped = await exchange.swap(
      { kind: "DEMO", reviewId: current.binding.reviewId, ...body },
      swap,
      origin,
    );
    return send(response, 204, undefined, swapped.cookies);
  }
  throw new ReviewRefused(404);
}

async function readStatus({
  current,
  child,
  run,
  deadline,
  exchange,
  labelUnavailable,
}: ReviewRequest) {
  if (!current) return { kind: "UNAVAILABLE" };
  requireActiveBinding(current);
  await exchange.check(current.binding, deadline);
  const status = statusOf(run, current.binding);
  if (status.kind === "UNAVAILABLE") return status;
  const subject = await readChildReviewPeople(
    child,
    {
      search: "",
      after: null,
      subject: current.binding.userId,
    },
    deadline,
    { cookie: current.session, userId: current.binding.userId },
  ).catch((error: unknown) => {
    if (error instanceof ReviewSessionRefused) throw error;
    deadline.throwIfAborted();
    labelUnavailable();
    return null;
  });
  // After the child answers: a binding replaced meanwhile may not take the answer with it.
  await exchange.check(current.binding, deadline);
  requireActiveBinding(current);
  return {
    ...status,
    person: subject?.people.find(({ id }) => id === current.binding.userId) ?? null,
  };
}

async function readDemoPeople(
  { exchange, child, deadline }: ReviewRequest,
  current: CurrentBinding,
  query: string | undefined,
): Promise<ReviewPeoplePage> {
  const { session, binding } = current;
  requireActiveBinding(current);
  const parsed = parseReviewPeopleParams(new URLSearchParams(query));
  if (!parsed.success) throw new ReviewRefused(400);
  await exchange.check(binding, deadline);
  const page = await readChildReviewPeople(child, parsed.data, deadline, {
    cookie: session,
    userId: binding.userId,
  });
  await exchange.check(binding, deadline);
  requireActiveBinding(current);
  return page;
}

function requireActiveBinding(current: CurrentBinding): void {
  if (current.binding.retirementOnly || !current.isCurrent()) throw new ReviewRefused(401);
}

function statusOf(run: ReviewDependencies["run"], { liveOrigin, ownerId, userId }: Binding) {
  if (run.candidate) {
    return liveOrigin
      ? {
          kind: "CANDIDATE" as const,
          runId: run.runId,
          url: `${liveOrigin}/sandbox-review/${run.runId}`,
          liveOrigin,
        }
      : { kind: "UNAVAILABLE" as const };
  }
  return { kind: "DEMO" as const, runId: run.runId, ownerId, userId, liveOrigin };
}

function requestOrigin(request: IncomingMessage, expected: string | null) {
  const origin = request.headers.origin;
  const parsed = z.url({ protocol: /^https?$/ }).safeParse(origin);
  if (
    !parsed.success ||
    (expected && expected !== origin) ||
    new URL(parsed.data).host !== request.headers.host
  ) {
    throw new ReviewRefused(403);
  }
  return parsed.data;
}

async function readBody<T>(
  request: IncomingMessage,
  schema: z.ZodType<T>,
  deadline: AbortSignal,
): Promise<T> {
  if (request.headers["content-type"]?.split(";", 1)[0] !== "application/json")
    throw new ReviewRefused(400);
  const abort = () => request.destroy();
  deadline.addEventListener("abort", abort, { once: true });
  try {
    let length = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of request as AsyncIterable<Buffer>) {
      length += chunk.length;
      if (length > MAX_REVIEW_BODY_BYTES) throw new ReviewRefused(400);
      chunks.push(chunk);
    }
    deadline.throwIfAborted();
    return schema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch {
    throw new ReviewRefused(400);
  } finally {
    deadline.removeEventListener("abort", abort);
  }
}

function send(response: ServerResponse, status: number, body?: unknown, cookies?: string[]) {
  if (response.destroyed || response.headersSent) return;
  response
    .writeHead(status, {
      ...SECURITY_HEADERS,
      "Content-Type": "application/json",
      ...(cookies ? { "Set-Cookie": cookies } : {}),
    })
    .end(body === undefined ? undefined : JSON.stringify(body));
}

const REVIEW_PATH = /^\/api\/sandbox-review(?:[/?]|$)/i;
const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};
