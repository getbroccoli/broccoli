import { request, type RequestOptions } from "node:http";
import type { TLSSocket } from "node:tls";

import { readBody } from "./readBody";

/**
 * One GET with a whole-request deadline and a byte bound on the answer, parsed as JSON; rejects
 * on anything else. Readouts cross a trust boundary, so neither side waits or reads without limit.
 */
export async function getJson({
  socketPath,
  createConnection,
  port,
  path,
  bearer,
  headers,
  timeoutMs,
  maxBytes,
  payload,
  signal,
}: {
  /** A Unix socket, or else `port` on loopback. */
  socketPath?: string;
  /** Opens one authenticated session under this request's signal. */
  createConnection?: (signal: AbortSignal) => Promise<TLSSocket>;
  port?: number;
  path: string;
  bearer: string;
  headers?: Record<string, string>;
  /** A caller that already bounded this request with `signal` leaves it out. */
  timeoutMs?: number;
  maxBytes: number;
  payload?: string;
  signal: AbortSignal;
}): Promise<{ status: number; body: unknown }> {
  signal.throwIfAborted();
  const socket = await createConnection?.(signal);
  try {
    signal.throwIfAborted();
    const { status, body } = await requestBody(
      sentOptions({
        socket,
        socketPath,
        port,
        path,
        bearer,
        headers,
        timeoutMs,
        payload,
        signal,
      }),
      { maxBytes, payload },
    );
    return { status, body: JSON.parse(body.toString("utf8")) as unknown };
  } finally {
    socket?.destroy();
  }
}

/** The request to send, bounded by `timeoutMs` when the caller gave one. */
function sentOptions({
  socket,
  socketPath,
  port,
  path,
  bearer,
  headers,
  timeoutMs,
  payload,
  signal,
}: {
  socket?: TLSSocket;
  socketPath?: string;
  port?: number;
  path: string;
  bearer: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  payload?: string;
  signal: AbortSignal;
}): RequestOptions {
  return {
    ...(socket
      ? { createConnection: () => socket }
      : socketPath
        ? { socketPath }
        : { host: "127.0.0.1", port }),
    method: payload === undefined ? "GET" : "POST",
    path,
    headers: {
      ...headers,
      authorization: `Bearer ${bearer}`,
      ...(payload === undefined ? {} : { "content-type": "application/json" }),
    },
    signal:
      timeoutMs === undefined ? signal : AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
  };
}

/** One HTTP request with a bounded response, without following a redirect. */
export function requestBody(
  options: RequestOptions,
  { maxBytes, payload, discard }: { maxBytes: number; payload?: string; discard?: boolean },
): Promise<{
  status: number;
  body: Buffer;
  bytes: number;
  cookies: string[];
  contentType?: string;
}> {
  return new Promise((resolve, reject) => {
    const call = request(options, (response) => {
      readBody(response, maxBytes, { discard }).then(
        ({ body, bytes }) =>
          resolve({
            status: response.statusCode ?? 0,
            body,
            bytes,
            cookies: response.headers["set-cookie"] ?? [],
            contentType: response.headers["content-type"],
          }),
        reject,
      );
    });
    call.on("error", reject);
    call.end(payload);
  });
}
