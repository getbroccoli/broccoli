import { createServer, type IncomingMessage, request, type ServerResponse } from "node:http";
import type { Socket } from "node:net";

import {
  admitRequest,
  type BrowserAdmission,
  type BrowserRequest,
  childAnswerHeaders,
  isSignedIn,
  policyHeaders,
} from "../domain";
import type { BrowserReview } from "./browserReview";
import { listenOnSlotSocket } from "./slotFiles";
import { MAX_BROWSER_CONNECTIONS } from "../http";
import { listenOnSlot } from "../helpers";

/** The runner parent's door to its child, which browsers reach through live's 8082 pipe. */
export interface ChildIngress {
  /**
   * Starts admitting browsers to the run; until then, and after `close`, a connection closes
   * without a byte.
   */
  open(run: BrowserAdmission, reviews?: BrowserReview): void;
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
  port,
  childPort,
  socketGroup,
}: {
  childPort: number;
  /** The group live runs as; unset keeps the creator's. */
  socketGroup?: number;
} & (
  { socketPath: string; port?: never } | { socketPath?: never; port: number }
)): Promise<ChildIngress> {
  let admitted: { run: BrowserAdmission; reviews?: BrowserReview } | undefined;
  const connections = new Set<Socket>();
  const server = createServer((browser, answer) => {
    if (admitted) admit(admitted.run, browser, answer, childPort, admitted.reviews);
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

  if (port !== undefined) {
    // Headroom for connections live replaced at its cap whose close has not reached the runner yet.
    server.maxConnections = 2 * MAX_BROWSER_CONNECTIONS;
    await listenOnSlot(server, { port });
  } else {
    await listenOnSlotSocket(server, socketPath, socketGroup);
  }

  return {
    open: (run, reviews) => {
      admitted = { run, reviews };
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
  reviews?: BrowserReview,
): void {
  const target = browser.url ?? "";
  // Only origin-form targets pass: Express also routes `http://host/path`, past the path check.
  if (!target.startsWith("/") || CHILD_READOUT_PATH.test(target)) {
    refuse(run, browser, answer, 404, [["content-type", "application/json"]], "{}");
    return;
  }
  const asked = { method: browser.method ?? "GET", path: target, headers: browser.headers };
  const decision = admitRequest(run, asked);
  if (decision.kind === "REFUSED") {
    refuse(run, browser, answer, decision.status, [["Content-Length", "0"]]);
    return;
  }
  if (reviews?.route(browser, answer)) return;
  forward(run, asked, decision.cookie, browser, answer, childPort, reviews);
}

/** The parent's own answer, with the policy; the unread request body is drained. */
function refuse(
  run: BrowserAdmission,
  browser: IncomingMessage,
  answer: ServerResponse,
  status: number,
  headers: [string, string][],
  body?: string,
): void {
  browser.resume();
  answer.writeHead(status, [...policyHeaders(run.importMapHash), ...headers].flat()).end(body);
}

function forward(
  run: BrowserAdmission,
  asked: BrowserRequest,
  cookie: string | undefined,
  browser: IncomingMessage,
  answer: ServerResponse,
  childPort: number,
  reviews?: BrowserReview,
): void {
  const toChild = request(
    {
      host: "127.0.0.1",
      port: childPort,
      method: browser.method,
      path: browser.url,
      headers: requestHeaders(browser.rawHeaders, cookie),
    },
    (fromChild) => {
      const status = fromChild.statusCode ?? 502;
      const headers = pairs(fromChild.rawHeaders).filter(
        ([name]) => !HOP_BY_HOP.has(name.toLowerCase()),
      );
      // The child is untrusted: an answer Node refuses to pass on closes only this connection.
      try {
        const forwarded = childAnswerHeaders(run, { request: asked, status, headers });
        if (reviews && isSignedIn(asked, status)) {
          forwarded.push(["Set-Cookie", reviews.ordinarySignIn(browser.headers.cookie ?? "")]);
        }
        answer.writeHead(status, forwarded.flat());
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
