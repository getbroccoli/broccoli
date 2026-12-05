import { createServer, type IncomingMessage, request, type ServerResponse } from "node:http";
import type { Socket } from "node:net";

import { admitRequest, type BrowserAdmission, childAnswerHeaders, policyHeaders } from "../domain";
import { listenOnSlotSocket } from "./slotFiles";

/** The runner parent's door to its child, which browsers reach through live's 8082 pipe. */
export interface ChildIngress {
  /**
   * Starts admitting browsers to the run; until then, and after `close`, a connection closes
   * without a byte.
   */
  open(run: BrowserAdmission): void;
  /** Stops forwarding and destroys every open connection. */
  close(): void;
  /** Stops listening. */
  stop(): Promise<void>;
}

/**
 * Listens on `socketPath` and forwards HTTP to the child's loopback port as the run's admission
 * decides: only the run's own cookies pass either way, and every answer carries the page policy.
 * The child's readout routes answer 404 here.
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
  let admitted: BrowserAdmission | undefined;
  const connections = new Set<Socket>();
  const server = createServer((browser, answer) => {
    if (admitted) admit(admitted, browser, answer, childPort);
    else answer.destroy();
  });
  server.on("connection", (socket: Socket) => {
    if (!admitted) {
      socket.destroy();
      return;
    }
    connections.add(socket);
    socket.once("close", () => connections.delete(socket));
  });
  server.on("clientError", (_error, socket: Socket) => socket.destroy());
  const closeAll = () => {
    admitted = undefined;
    for (const socket of connections) socket.destroy();
  };

  await listenOnSlotSocket(server, socketPath, socketGroup);

  return {
    open: (run) => {
      admitted = run;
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

function admit(
  run: BrowserAdmission,
  browser: IncomingMessage,
  answer: ServerResponse,
  childPort: number,
): void {
  const target = browser.url ?? "";
  // Only origin-form targets pass: Express also routes `http://host/path`, past the path check.
  if (!target.startsWith("/") || CHILD_READOUT_PATH.test(target)) {
    answer
      .writeHead(
        404,
        [...policyHeaders(run.importMapHash), ["content-type", "application/json"]].flat(),
      )
      .end("{}");
    browser.resume();
    return;
  }
  const asked = { method: browser.method ?? "GET", path: target, headers: browser.headers };
  const decision = admitRequest(run, asked);
  if (decision.kind === "REFUSED") {
    browser.resume();
    answer.writeHead(
      decision.status,
      [...policyHeaders(run.importMapHash), ["Content-Length", "0"]].flat(),
    );
    answer.end();
    return;
  }
  const toChild = request(
    {
      host: "127.0.0.1",
      port: childPort,
      method: browser.method,
      path: browser.url,
      headers: requestHeaders(browser.rawHeaders, decision.cookie),
    },
    (fromChild) => {
      const status = fromChild.statusCode ?? 502;
      const headers = pairs(fromChild.rawHeaders).filter(
        ([name]) => !HOP_BY_HOP.has(name.toLowerCase()),
      );
      // The child is untrusted: an answer Node refuses to pass on closes only this connection.
      try {
        answer.writeHead(
          status,
          childAnswerHeaders(run, { request: asked, status, headers }).flat(),
        );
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

/** The browser's headers for the child, with `cookie` as admission narrowed it. */
function requestHeaders(raw: string[], cookie: string | undefined): string[] {
  const headers = pairs(raw).filter(([name]) => {
    const key = name.toLowerCase();
    return !HOP_BY_HOP.has(key) && key !== "cookie";
  });
  return (cookie === undefined ? headers : [...headers, ["Cookie", cookie]]).flat();
}

function pairs(raw: string[]): [string, string][] {
  const result: [string, string][] = [];
  for (let index = 0; index < raw.length; index += 2) {
    result.push([raw[index]!, raw[index + 1]!]);
  }
  return result;
}
