import { rm } from "node:fs/promises";
import { createServer, type IncomingMessage, request, type ServerResponse } from "node:http";
import type { Socket } from "node:net";

import { keepSandboxCookies, type SandboxSlot, setsSandboxCookie } from "../domain";
import { groupReadable } from "./slotFiles";

/** The runner parent's door to its child, which browsers reach through live's pipe on the slot's port. */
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
 * each request and answer passes unchanged.
 */
export async function startChildIngress({
  socketPath,
  childPort,
  slot,
  socketGroup,
}: {
  socketPath: string;
  childPort: number;
  /** The runner's slot: only its cookies pass. */
  slot: SandboxSlot;
  /** The group live runs as; unset keeps the creator's. */
  socketGroup?: number;
}): Promise<ChildIngress> {
  let forwarding = false;
  const connections = new Set<Socket>();
  const server = createServer((browser, answer) => forward(browser, answer, childPort, slot));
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

function forward(
  browser: IncomingMessage,
  answer: ServerResponse,
  childPort: number,
  slot: SandboxSlot,
): void {
  const toChild = request(
    {
      host: "127.0.0.1",
      port: childPort,
      method: browser.method,
      path: browser.url,
      headers: requestHeaders(browser.rawHeaders, slot),
    },
    (fromChild) => {
      // The child is untrusted: an answer Node refuses to pass on closes only this connection.
      try {
        answer.writeHead(fromChild.statusCode ?? 502, responseHeaders(fromChild.rawHeaders, slot));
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

/** The browser's headers for the child: its cookies narrowed to the slot's own. */
function requestHeaders(raw: string[], slot: SandboxSlot): string[] {
  const headers: [string, string][] = [];
  for (const [name, value] of pairs(raw)) {
    const key = name.toLowerCase();
    if (HOP_BY_HOP.has(key)) continue;
    const kept = key === "cookie" ? keepSandboxCookies(value, slot) : value;
    if (kept !== undefined) headers.push([name, kept]);
  }
  return headers.flat();
}

/**
 * The child's headers for the browser: only `Set-Cookie`s of the slot's own cookies, and no
 * `Clear-Site-Data`, which would clear the cookies of live and the other slot on the same site.
 */
function responseHeaders(raw: string[], slot: SandboxSlot): string[] {
  return pairs(raw)
    .filter(([name, value]) => {
      const key = name.toLowerCase();
      if (HOP_BY_HOP.has(key) || key === "clear-site-data") return false;
      return key !== "set-cookie" || setsSandboxCookie(value, slot);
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
