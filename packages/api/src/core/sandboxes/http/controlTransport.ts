import { chmod, rm } from "node:fs/promises";
import { createServer, request, type RequestListener } from "node:http";

/** How live and a slot's runner reach each other: a Unix socket on self-hosted, its own on managed. */
export interface ControlTransport {
  serve(handler: RequestListener): Promise<{ close(): Promise<void> }>;
  send(request: ControlRequest): Promise<{ status: number; body: unknown }>;
}

export interface ControlRequest {
  method: "GET" | "POST";
  path: string;
  credential?: string;
  body?: unknown;
}

/** Serves on a Unix socket: removes a stale file first, then mode 0660 for the runner's group. */
export function unixSocketControlTransport(socketPath: string): ControlTransport {
  return {
    async serve(handler) {
      await rm(socketPath, { force: true });
      const server = createServer(handler);
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject).listen(socketPath, () => {
          server.off("error", reject);
          resolve();
        });
      });
      await chmod(socketPath, 0o660);
      return {
        close: () =>
          new Promise<void>((resolve, reject) => {
            server.close((error) => (error ? reject(error) : resolve()));
            server.closeAllConnections();
          }),
      };
    },
    send: ({ method, path, credential, body }) =>
      new Promise((resolve, reject) => {
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const call = request(
          {
            socketPath,
            method,
            path,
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
              const text = Buffer.concat(chunks).toString("utf8");
              resolve({ status: response.statusCode ?? 0, body: text ? JSON.parse(text) : null });
            });
          },
        );
        call.on("error", reject);
        call.end(payload);
      }),
  };
}
