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
  maxBytes: number;
  payload?: string;
  signal: AbortSignal;
}): Promise<{ status: number; body: unknown }> {
  signal.throwIfAborted();
  const socket = await createConnection?.(signal);
  try {
    signal.throwIfAborted();
    const { status, body } = await requestBody(
      {
        ...(socket
          ? { createConnection: () => socket }
          : socketPath
            ? { socketPath }
            : { host: "127.0.0.1", port }),
        method: payload === undefined ? "GET" : "POST",
        path,
        headers: {
          authorization: `Bearer ${bearer}`,
          ...(payload === undefined ? {} : { "content-type": "application/json" }),
        },
        signal,
      },
      { maxBytes, payload },
    );
    return { status, body: JSON.parse(body.toString("utf8")) as unknown };
  } finally {
    socket?.destroy();
  }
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
