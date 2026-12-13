import type { IncomingMessage } from "node:http";

import {
  graphqlRelayReply,
  graphqlRelayRequest,
  MAX_GRAPHQL_RELAY_REQUEST_BYTES,
  MAX_READOUT_PAGE_BYTES,
  MAX_READOUT_RESPONSE_BYTES,
  READOUT_TIMEOUT_MS,
  sandboxCookiePrefix,
  sandboxPersonRefused,
  SANDBOX_PERSON_REFUSED_STATUS,
} from "../domain";
import { readBody, requestBody } from "../helpers";
import type { ReadoutRun } from "./runReadout";

/** The claimed child's endpoint and the origin of its auth configuration. */
export interface GraphqlChild {
  port: number;
  origin: string;
  signal: AbortSignal;
  isReady(): boolean;
}

/** Exchanges a fresh sample ticket and forwards one operation to the same ready child. */
export async function relayGraphql(
  request: IncomingMessage,
  {
    run,
    child,
    isServed,
    signal,
  }: {
    run: ReadoutRun;
    child: GraphqlChild;
    isServed: () => boolean;
    signal: AbortSignal;
  },
): Promise<{ status: number; body: unknown }> {
  try {
    const call = await readCall(request, child, signal);
    if (!call) return refused(503);
    const { ticket, operation, deadlineAt, relaySignal } = call;
    const requireServing = () => {
      if (!isServed() || !child.isReady() || child.signal.aborted) throw new RunUnavailable(404);
      if (Date.now() >= deadlineAt) throw new RunUnavailable(503);
      relaySignal.throwIfAborted();
    };

    await requireReady(run, requireServing, relaySignal);
    const exchange = await exchangeTicket(child, ticket, relaySignal);
    if (exchange.status === 401) return refused(SANDBOX_PERSON_REFUSED_STATUS);
    if (exchange.status === SANDBOX_PERSON_REFUSED_STATUS) return nameRefused(exchange.body);
    const cookie =
      exchange.status === 303 ? sessionCookie(exchange.cookies, run.runId, child) : null;
    if (!cookie) return refused(502);

    await requireReady(run, requireServing, relaySignal);
    const reply = await postToChild(child, "/api/graphql", operation, {
      signal: relaySignal,
      cookie,
      maxBytes: MAX_READOUT_PAGE_BYTES - exchange.bytes,
    });
    requireServing();
    if (!isGraphqlReply(reply)) return refused(502);
    const encoded = encodeReply(reply.body);
    if (encoded.length > MAX_READOUT_RESPONSE_BYTES) return refused(502);
    requireServing();
    return { status: 200, body: encoded };
  } catch (error) {
    return refused(error instanceof RunUnavailable ? error.status : 503);
  }
}

/** The bounded request's operation and ticket, with the time its caller allows; null once past. */
async function readCall(request: IncomingMessage, child: GraphqlChild, signal: AbortSignal) {
  const incoming = AbortSignal.any([signal, AbortSignal.timeout(READOUT_TIMEOUT_MS)]);
  const { body } = await readBody(request, MAX_GRAPHQL_RELAY_REQUEST_BYTES, { signal: incoming });
  const { ticket, deadlineAt, ...operation } = graphqlRelayRequest.parse(
    JSON.parse(body.toString("utf8")),
  );
  const remaining = deadlineAt - Date.now();
  if (remaining <= 0 || remaining > READOUT_TIMEOUT_MS) return null;
  return {
    ticket,
    operation,
    deadlineAt,
    relaySignal: AbortSignal.any([signal, child.signal, AbortSignal.timeout(remaining)]),
  };
}

function encodeReply(body: Buffer): Buffer {
  const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  const envelope = graphqlRelayReply.parse({ result: parsed });
  return Buffer.from(JSON.stringify(envelope));
}

class RunUnavailable extends Error {
  constructor(readonly status: 404 | 503) {
    super("Sandbox run is unavailable");
  }
}

async function requireReady(
  run: ReadoutRun,
  requireServing: () => void,
  signal: AbortSignal,
): Promise<void> {
  requireServing();
  const check = await run.checkRun(signal);
  if (check !== "RUN_READY") throw new RunUnavailable(check === "LIVE_UNREACHABLE" ? 503 : 404);
  requireServing();
}

function exchangeTicket(child: GraphqlChild, ticket: string, signal: AbortSignal) {
  return postToChild(
    child,
    "/api/auth/sandbox/sign-in",
    { ticket },
    {
      signal,
      maxBytes: MAX_READOUT_PAGE_BYTES,
    },
  );
}

function postToChild(
  child: GraphqlChild,
  path: string,
  body: unknown,
  {
    signal,
    cookie,
    maxBytes,
  }: {
    signal: AbortSignal;
    cookie?: string;
    maxBytes: number;
  },
) {
  return requestBody(
    {
      host: "127.0.0.1",
      port: child.port,
      method: "POST",
      path,
      headers: {
        host: new URL(child.origin).host,
        origin: child.origin,
        "content-type": "application/json",
        ...(cookie === undefined ? {} : { cookie }),
      },
      signal,
    },
    { payload: JSON.stringify(body), maxBytes },
  );
}

function sessionCookie(cookies: string[], runId: string, child: GraphqlChild): string | null {
  const secure = new URL(child.origin).protocol === "https:";
  const name = `${sandboxCookiePrefix("AGENT", runId, secure)}.session_token=`;
  const matching = cookies
    .map((value) => value.split(";", 1)[0]!)
    .filter((pair) => pair.startsWith(name) && pair.length > name.length);
  return matching.length === 1 ? matching[0]! : null;
}

function isGraphqlReply({
  status,
  contentType,
}: {
  status: number;
  contentType?: string;
}): boolean {
  const mediaType = contentType?.split(";", 1)[0]?.trim().toLowerCase();
  return (
    status >= 200 &&
    (status < 300 || status >= 400) &&
    (mediaType === "application/json" || mediaType === "application/graphql-response+json")
  );
}

function refused(status: number) {
  return { status, body: {} };
}

/**
 * The child's refusal for a ticket naming nobody, reduced to its fixed reason: the words live in
 * live's own code and name the person the caller asked about, never a sandbox's text.
 */
function nameRefused(body: Buffer) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(body);
    return {
      status: SANDBOX_PERSON_REFUSED_STATUS,
      body: sandboxPersonRefused.parse(JSON.parse(text)),
    };
  } catch {
    return refused(502);
  }
}
