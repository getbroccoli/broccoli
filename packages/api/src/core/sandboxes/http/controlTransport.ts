import { chmod, rm } from "node:fs/promises";
import { createServer, request, type RequestListener } from "node:http";

/** How live and a slot's runner reach each other: a Unix socket on self-hosted, its own on managed. */
export interface ControlTransport {
  serve(handler: RequestListener): Promise<{ close(): Promise<void> }>;
  send(request: ControlRequest): Promise<{ status: number; body: unknown }>;
  /** A GET whose answer is raw bytes, such as a package; rejects above 16 MiB. */
  fetchBytes(request: { path: string; credential: string; signal?: AbortSignal }): Promise<{
    status: number;
    bytes: Buffer;
  }>;
}

export interface ControlRequest {
  method: "GET" | "POST";
  path: string;
  credential?: string;
  body?: unknown;
  signal?: AbortSignal;
}

/** A control call live has not answered within this long counts as live unreachable, so a stalled live never holds up the runner. */
const SEND_TIMEOUT_MS = 10_000;
/** A package fetch has this long to finish. */
const FETCH_TIMEOUT_MS = 60_000;
/** The largest module package, the loader's own limit. */
const MAX_FETCHED_BYTES = 16 * 1024 * 1024;

/** Serves on a Unix socket: removes a stale file first, then mode 0660 for the runner's group. */
export function unixSocketControlTransport(
  socketPath: string,
  startup?: AbortSignal,
): ControlTransport {
  return {
    async serve(handler) {
      startup?.throwIfAborted();
      await rm(socketPath, { force: true });
      startup?.throwIfAborted();
      const server = createServer((request, response) => {
        if (startup?.aborted) {
          response.destroy();
          return;
        }
        handler(request, response);
      });
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject).listen(socketPath, () => {
          server.off("error", reject);
          resolve();
        });
      });
      let closing: Promise<void> | undefined;
      const close = () => {
        startup?.removeEventListener("abort", abort);
        return (closing ??= new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
          server.closeAllConnections();
        }));
      };
      const abort = () => {
        void close().catch(() => {});
      };
      startup?.addEventListener("abort", abort, { once: true });
      try {
        startup?.throwIfAborted();
        await chmod(socketPath, 0o660);
        startup?.throwIfAborted();
        return { close };
      } catch (error) {
        await close();
        throw error;
      }
    },
    send: ({ method, path, credential, body, signal }) =>
      new Promise((resolve, reject) => {
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const call = request(
          {
            socketPath,
            method,
            path,
            timeout: SEND_TIMEOUT_MS,
            signal,
            headers: {
              ...(credential ? { authorization: `Bearer ${credential}` } : {}),
              ...(payload ? { "content-type": "application/json" } : {}),
            },
          },
          (response) => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk: Buffer) => chunks.push(chunk));
            response.on("error", reject);
            response.on("end", () => {
              try {
                const text = Buffer.concat(chunks).toString("utf8");
                resolve({ status: response.statusCode ?? 0, body: text ? JSON.parse(text) : null });
              } catch (error) {
                reject(new Error("Live's control answer is not JSON", { cause: error }));
              }
            });
          },
        );
        call.on("timeout", () => call.destroy(new Error("Live did not answer in time")));
        call.on("error", reject);
        call.end(payload);
      }),
    fetchBytes: ({ path, credential, signal }) =>
      new Promise((resolve, reject) => {
        // A whole-request deadline, so a trickled answer can't hold the runner.
        const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
        const call = request(
          {
            socketPath,
            method: "GET",
            path,
            headers: { authorization: `Bearer ${credential}` },
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
          },
          (response) => {
            const chunks: Buffer[] = [];
            let length = 0;
            response.on("data", (chunk: Buffer) => {
              length += chunk.length;
              if (length > MAX_FETCHED_BYTES) {
                call.destroy(new Error("Live's answer is larger than a package may be"));
                return;
              }
              chunks.push(chunk);
            });
            response.on("error", reject);
            response.on("end", () =>
              resolve({ status: response.statusCode ?? 0, bytes: Buffer.concat(chunks) }),
            );
          },
        );
        call.on("error", reject);
        call.end();
      }),
  };
}
