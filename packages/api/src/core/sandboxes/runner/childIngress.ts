import { rm } from "node:fs/promises";
import { createServer, type IncomingMessage, request, type ServerResponse } from "node:http";
import type { Socket } from "node:net";

import { keepSandboxCookies, setsSandboxCookie } from "../domain";
import { groupReadable } from "./slotFiles";

/** The runner parent's door to its child, which browsers reach through live's 8082 pipe. */
export interface ChildIngress {
  /** Starts forwarding to the child; until then, and after `close`, a connection closes without a byte. */
  open(): void;
  /** Stops forwarding and destroys every open connection. */
  close(): void;
  /** Stops listening. */
  stop(): Promise<void>;
}

/**
 * Listens on `socketPath` and forwards HTTP to the child's loopback port. Browsers send a host's
 * cookies to every port of it, so only the sandbox's own cookies pass, either way; the rest of
 * each request and answer passes unchanged. The child's readout routes answer 404 here.
 */
export async function startChildIngress({
  socketPath,
  childPort,
  socketGroup,
}: {
  socketPath: string;
  childPort: number;
  /** The group live runs as; unset keeps the creator's. */
  socketGroup?: number;
}): Promise<ChildIngress> {
  let forwarding = false;
  const connections = new Set<Socket>();
  const server = createServer((browser, answer) => forward(browser, answer, childPort));
  server.on("connection", (socket: Socket) => {
    if (!forwarding) {
      socket.destroy();
      return;
    }
    connections.add(socket);
    socket.once("close", () => connections.delete(socket));
  });
  server.on("clientError", (_error, socket: Socket) => socket.destroy());
  const closeAll = () => {
    forwarding = false;
    for (const socket of connections) socket.destroy();
  };

  await rm(socketPath, { force: true });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(socketPath, () => {
      server.off("error", reject);
      resolve();
    });
  });
  await groupReadable(socketPath, 0o660, socketGroup);

  return {
    open: () => {
      forwarding = true;
    },
    close: closeAll,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        closeAll();
      }),
  };
}

/** Headers that belong to one connection, which Node sets anew on each side. */
const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-connection",
  "transfer-encoding",
  "te",
  "trailer",
  "upgrade",
]);

/** The child's readout routes, which only its runner calls; Express matches paths in any case. */
const CHILD_READOUT_PATH = /^\/+sandbox-readout(?:[/?]|$)/i;

function forward(browser: IncomingMessage, answer: ServerResponse, childPort: number): void {
  const target = browser.url ?? "";
  // Only origin-form targets pass: Express also routes `http://host/path`, past the path check.
  if (!target.startsWith("/") || CHILD_READOUT_PATH.test(target)) {
    answer.writeHead(404, { "content-type": "application/json" }).end("{}");
    browser.resume();
    return;
  }
  const toChild = request(
    {
      host: "127.0.0.1",
      port: childPort,
      method: browser.method,
      path: browser.url,
      headers: requestHeaders(browser.rawHeaders),
    },
    (fromChild) => {
      // The child is untrusted: an answer Node refuses to pass on closes only this connection.
      try {
        answer.writeHead(fromChild.statusCode ?? 502, responseHeaders(fromChild.rawHeaders));
        fromChild.pipe(answer);
      } catch {
        fromChild.destroy();
        answer.destroy();
      }
    },
  );
  // The child stopped answering: the browser's connection closes, as a plain pipe's would.
  toChild.on("error", () => answer.destroy());
  answer.on("close", () => {
    if (!answer.writableFinished) toChild.destroy();
  });
  browser.pipe(toChild);
}

/** The browser's headers for the child: its cookies narrowed to the sandbox's own. */
function requestHeaders(raw: string[]): string[] {
  const headers: [string, string][] = [];
  for (const [name, value] of pairs(raw)) {
    const key = name.toLowerCase();
    if (HOP_BY_HOP.has(key)) continue;
    const kept = key === "cookie" ? keepSandboxCookies(value) : value;
    if (kept !== undefined) headers.push([name, kept]);
  }
  return headers.flat();
}

/** The child's headers for the browser: only `Set-Cookie`s of the sandbox's own cookies. */
function responseHeaders(raw: string[]): string[] {
  return pairs(raw)
    .filter(([name, value]) => {
      const key = name.toLowerCase();
      return !HOP_BY_HOP.has(key) && (key !== "set-cookie" || setsSandboxCookie(value));
    })
    .flat();
}

function pairs(raw: string[]): [string, string][] {
  const result: [string, string][] = [];
  for (let index = 0; index < raw.length; index += 2) {
    result.push([raw[index]!, raw[index + 1]!]);
  }
  return result;
}
