import { chmod, rm } from "node:fs/promises";
import { createServer, request, type RequestListener, type RequestOptions } from "node:http";

import { listenOnSlot } from "../helpers";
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

/** Sends a control request to live; a managed slot's runner reaches it over its own sessions. */
export type ControlSender = Pick<ControlTransport, "send">;

export interface ControlRequest {
  method: "GET" | "POST";
  path: string;
  credential?: string;
  body?: unknown;
  signal?: AbortSignal;
}

/** A control call live has not answered within this long counts as live unreachable, so a stalled live never holds up the runner. */
export const SEND_TIMEOUT_MS = 10_000;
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
      await listenOnSlot(server, { path: socketPath });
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
    ...controlRequests(() => ({ socketPath })),
  };
}

/** Reuses the control request and reply protocol with either transport's connection. */
export function controlRequests(
  connection: (signal?: AbortSignal) => RequestOptions | Promise<RequestOptions>,
): Pick<ControlTransport, "send" | "fetchBytes"> {
  return {
    async send({ method, path, credential, body, signal }) {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const target = await connection(signal);
      return new Promise((resolve, reject) => {
        const call = request(
          {
            ...target,
            method,
            path,
            timeout: SEND_TIMEOUT_MS,
            signal: signal ?? target.signal,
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
      });
    },
    async fetchBytes({ path, credential, signal: callerSignal }) {
      // A whole-request deadline, so a trickled answer can't hold the runner.
      const timeout = AbortSignal.timeout(FETCH_TIMEOUT_MS);
      const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout;
      const target = await connection(signal);
      return new Promise((resolve, reject) => {
        const call = request(
          {
            ...target,
            method: "GET",
            path,
            headers: { authorization: `Bearer ${credential}` },
            signal,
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
      });
    },
  };
}
