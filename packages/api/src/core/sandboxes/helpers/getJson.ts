import { type IncomingMessage, request } from "node:http";

/**
 * One GET with a whole-request deadline and a byte bound on the answer, parsed as JSON; rejects
 * on anything else. Readouts cross a trust boundary, so neither side waits or reads without limit.
 */
export function getJson({
  socketPath,
  port,
  path,
  bearer,
  timeoutMs,
  maxBytes,
}: {
  /** A Unix socket, or else `port` on loopback. */
  socketPath?: string;
  port?: number;
  path: string;
  bearer: string;
  timeoutMs: number;
  maxBytes: number;
}): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const call = request(
      {
        ...(socketPath ? { socketPath } : { host: "127.0.0.1", port }),
        method: "GET",
        path,
        headers: { authorization: `Bearer ${bearer}` },
        signal: AbortSignal.timeout(timeoutMs),
      },
      (response) => {
        readJson(response, maxBytes, () => call.destroy(new Error("The answer is too large"))).then(
          (body) => resolve({ status: response.statusCode ?? 0, body }),
          reject,
        );
      },
    );
    call.on("error", reject);
    call.end();
  });
}

/** The answer's JSON; calls `tooLarge` and stops reading once it passes `maxBytes`. */
function readJson(response: IncomingMessage, maxBytes: number, tooLarge: () => void) {
  return new Promise<unknown>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    response.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) return tooLarge();
      chunks.push(chunk);
    });
    response.on("error", reject);
    response.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(new Error("The answer is not JSON", { cause: error }));
      }
    });
  });
}
