import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { Agent, createServer, request, type IncomingMessage, type RequestOptions } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { expect, it, onTestFinished } from "vitest";

import { contentSecurityPolicy, type BrowserAdmission } from "../domain";
import { startChildIngress } from "../runner";

const portRun: BrowserAdmission = {
  slot: "AGENT",
  runId: "current",
  origin: null,
  ownSite: false,
  importMapHash: "fixture",
};
const siteRun = { ...portRun, origin: "https://current.runs.test", ownSite: true };

it.each([
  [404, { "service-worker": "script", host: "other.test" }],
  [421, { host: "other.test" }],
  [403, { host: "current.runs.test", "sec-fetch-site": "same-site" }],
] as const)(
  "returns an empty %i with the parent's policies before reaching the child",
  async (status, headers) => {
    const { ingress, socketPath, child } = await echoServer();
    const seen: string[] = [];
    child.on("request", (req) => seen.push(req.url!));
    ingress.open(siteRun);
    const response = await new Promise<IncomingMessage>((resolve, reject) =>
      request({ socketPath, headers }, resolve).once("error", reject).end(),
    );
    expect(await text(response)).toBe("");
    expect(response.statusCode).toBe(status);
    expect(response.headers["content-length"]).toBe("0");
    expect(response.headers["content-security-policy"]).toBe(
      contentSecurityPolicy(siteRun.importMapHash),
    );
    expect(response.headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(seen).toEqual([]);
  },
);

it("forwards only the current host cookie to a child on its own site", async () => {
  const { ingress, socketPath } = await echoServer();
  ingress.open(siteRun);
  const own = "__Host-broccoli-sandbox-agent-current.session_token=fixture";
  const response = await send(socketPath, {
    headers: {
      host: "current.runs.test",
      cookie: [
        own,
        "broccoli-sandbox-agent-current.session_token=plain",
        "__Host-broccoli-sandbox-agent-earlier.session_token=old",
        "better-auth.session_token=live",
      ].join("; "),
    },
  });
  expect(response.echo.cookie).toBe(own);
});

it("drops the Cookie header when it contains only live cookies", async () => {
  const { ingress, socketPath } = await echoServer();
  ingress.open(portRun);

  const response = await send(socketPath, {
    headers: { cookie: "better-auth.session_token=live-session-synthetic" },
  });

  expect(response.echo.cookie).toBeUndefined();
});

it("returns only sandbox Set-Cookie headers with their attributes intact", async () => {
  const sandboxCookie =
    "broccoli-sandbox-agent-current.session_token=s1; Path=/; HttpOnly; SameSite=Lax";
  const { ingress, socketPath } = await echoServer(200, {
    "Clear-Site-Data": '"storage"',
    "Service-Worker-Allowed": "/",
    "Cross-Origin-Opener-Policy": "unsafe-none",
    "Set-Cookie": [sandboxCookie, "better-auth.session_token=forged; Path=/; HttpOnly"],
  });
  ingress.open(portRun);

  const response = await send(socketPath);

  expect(response.headers["set-cookie"]).toEqual([sandboxCookie]);
  expect(response.headers["clear-site-data"]).toBeUndefined();
  expect(response.headers["service-worker-allowed"]).toBeUndefined();
  expect(response.headers["cross-origin-opener-policy"]).toBe("same-origin");
  expect(response.headers["content-security-policy"]).toBe(
    contentSecurityPolicy(portRun.importMapHash),
  );
});

it("forwards the sign-in POST and the child's redirect unchanged", async () => {
  const { ingress, socketPath } = await echoServer(303, { Location: "/" });
  ingress.open(portRun);
  const path = "/api/auth/sandbox/sign-in?x=1";
  const body = JSON.stringify({ ticket: "synthetic-ticket" });

  const response = await send(
    socketPath,
    {
      method: "POST",
      path,
      headers: { host: "localhost:8082", "content-type": "application/json" },
    },
    body,
  );

  expect(response.echo).toEqual({
    method: "POST",
    url: path,
    host: "localhost:8082",
    contentType: "application/json",
    body,
  });
  expect(response.status).toBe(303);
  expect(response.headers.location).toBe("/");
  expect(response.headers["content-type"]).toBe("application/json");
});

it("closes a connection without sending a byte before ingress opens", async () => {
  const { socketPath } = await echoServer();
  const socket = connect(socketPath);
  socket.resume();

  await once(socket, "close");

  expect(socket.bytesRead).toBe(0);
});

it(
  "closing ingress destroys an open keep-alive connection and refuses the next one",
  { timeout: 2000 },
  async () => {
    const { ingress, socketPath } = await echoServer();
    ingress.open(portRun);
    const agent = new Agent({ keepAlive: true });
    onTestFinished(() => agent.destroy());
    const { socket } = await send(socketPath, { agent });
    expect(socket.destroyed).toBe(false);
    const closed = once(socket, "close");

    ingress.close();

    await closed;
    expect(socket.destroyed).toBe(true);
    const next = connect(socketPath);
    next.resume();
    await once(next, "close");
    expect(next.bytesRead).toBe(0);
  },
);

it.each([
  "/sandbox-readout/v1/mail",
  "/sandbox-readout/v1/mail/",
  "/sandbox-readout/v1/mail?limit=1",
])("refuses %s without forwarding the request", async (path) => {
  const { ingress, socketPath, child } = await echoServer();
  const seen: string[] = [];
  child.on("request", (req) => seen.push(req.url!));
  ingress.open(portRun);

  const response = await new Promise<IncomingMessage>((resolve, reject) =>
    request({ socketPath, path }, resolve).once("error", reject).end(),
  );
  await text(response);
  expect(response.statusCode).toBe(404);
  expect(seen).toEqual([]);
});

it("refuses a server-wide OPTIONS request before it reaches the child", async () => {
  const { ingress, socketPath, child } = await echoServer();
  const seen: string[] = [];
  child.on("request", (req) => seen.push(req.url!));
  ingress.open(portRun);

  const response = await send(socketPath, { method: "OPTIONS", path: "*" });

  expect(seen).toEqual([]);
  expect(response.status).toBe(404);
  expect(response.echo).toEqual({});
});

async function echoServer(status = 200, headers: Record<string, string | string[]> = {}) {
  const child = createServer((req, res) => {
    void text(req).then((body) => {
      res.writeHead(status, { "Content-Type": "application/json", ...headers });
      res.end(
        JSON.stringify({
          method: req.method,
          url: req.url,
          host: req.headers.host,
          cookie: req.headers.cookie,
          contentType: req.headers["content-type"],
          body,
        }),
      );
    });
  });
  child.listen(0, "127.0.0.1");
  await once(child, "listening");
  onTestFinished(async () => {
    const closed = once(child, "close");
    child.close();
    child.closeAllConnections();
    await closed;
  });
  const folder = await mkdtemp(join(tmpdir(), "broccoli-ingress-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const socketPath = join(folder, "ingress.sock");
  const ingress = await startChildIngress({
    socketPath,
    childPort: (child.address() as AddressInfo).port,
  });
  onTestFinished(() => ingress.stop());
  return { ingress, socketPath, child };
}

async function send(socketPath: string, options: RequestOptions = {}, body?: string) {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    request({ socketPath, ...options }, resolve)
      .once("error", reject)
      .end(body);
  });
  const socket = response.socket;
  const echo = JSON.parse(await text(response)) as Record<string, unknown>;
  return { status: response.statusCode, headers: response.headers, socket, echo };
}
