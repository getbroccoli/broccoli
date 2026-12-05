import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { Agent, createServer, request, type IncomingMessage, type RequestOptions } from "node:http";
import { connect, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { expect, it, onTestFinished } from "vitest";

import { startChildIngress } from "../runner";

it("passes only the sandbox's cookies to the child", async () => {
  const { ingress, socketPath } = await echoServer();
  ingress.open();

  const response = await send(socketPath, {
    headers: {
      cookie:
        "theme=dark; better-auth.session_token=live-session-synthetic; broccoli-sandbox.session_token=sandbox-session-synthetic",
    },
  });

  expect(response.echo.cookie).toBe("broccoli-sandbox.session_token=sandbox-session-synthetic");
});

it("drops the Cookie header when it contains only live cookies", async () => {
  const { ingress, socketPath } = await echoServer();
  ingress.open();

  const response = await send(socketPath, {
    headers: { cookie: "better-auth.session_token=live-session-synthetic" },
  });

  expect(response.echo.cookie).toBeUndefined();
});

it("returns only sandbox Set-Cookie headers with their attributes intact", async () => {
  const sandboxCookie = "broccoli-sandbox.session_token=s1; Path=/; HttpOnly; SameSite=Lax";
  const { ingress, socketPath } = await echoServer(200, {
    "Set-Cookie": [sandboxCookie, "better-auth.session_token=forged; Path=/; HttpOnly"],
  });
  ingress.open();

  const response = await send(socketPath);

  expect(response.headers["set-cookie"]).toEqual([sandboxCookie]);
});

it("drops Clear-Site-Data from the child's response", async () => {
  const { ingress, socketPath } = await echoServer(200, {
    "Clear-Site-Data": '"cookies"',
    "Cache-Control": "no-store",
  });
  ingress.open();

  const response = await send(socketPath);

  expect(response.headers["clear-site-data"]).toBeUndefined();
  expect(response.headers["cache-control"]).toBe("no-store");
});

it("forwards the sign-in POST and the child's redirect unchanged", async () => {
  const { ingress, socketPath } = await echoServer(303, { Location: "/" });
  ingress.open();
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
    ingress.open();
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

it.each(["", "__Secure-"])(
  "keeps all three sessions in one cookie jar with prefix %j",
  async (secure) => {
    const agent = secure + "broccoli-sandbox.session_token=agent";
    const people = secure + "broccoli-people-sandbox.session_token=people";
    const live = secure + "better-auth.session_token=live";
    const jar = new Map([[live.split("=")[0]!, live]]);
    const paths = [];
    for (const [slot, own, other] of [
      ["AGENT", agent, people],
      ["PEOPLE", people, agent],
    ] as const) {
      const attributes = "; Path=/; HttpOnly" + (secure ? "; Secure" : "");
      const unrelated = [
        live,
        other,
        "broccoli-sandboxx.a=x",
        "xbroccoli-sandbox.a=x",
        "broccoli-sandbox=x",
        "__Host-broccoli-sandbox.a=x",
      ];
      const { ingress, socketPath } = await echoServer(
        200,
        {
          "Set-Cookie": [own, ...unrelated].map((pair) => pair + attributes),
        },
        slot,
      );
      ingress.open();
      const response = await send(socketPath, {
        headers: { host: "hr.example.com", cookie: [...jar.values()].join("; ") },
      });
      expect(response.headers["set-cookie"]).toEqual([own + attributes]);
      for (const header of response.headers["set-cookie"]!) {
        const pair = header.split(";")[0]!;
        jar.set(pair.split("=")[0]!, pair);
      }
      paths.push({ socketPath, own });
    }
    expect([...jar.values()]).toEqual([live, agent, people]);
    const cookie = [
      ...jar.values(),
      "broccoli-sandboxx.a=x",
      "xbroccoli-sandbox.a=x",
      "broccoli-sandbox=x",
      "__Host-broccoli-sandbox.a=x",
    ].join("; ");
    for (const { socketPath, own } of paths) {
      expect(
        (await send(socketPath, { headers: { host: "hr.example.com", cookie } })).echo.cookie,
      ).toBe(own);
    }
  },
);

async function echoServer(
  status = 200,
  headers: Record<string, string | string[]> = {},
  slot: "AGENT" | "PEOPLE" = "AGENT",
) {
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
    slot,
    socketPath,
    childPort: (child.address() as AddressInfo).port,
  });
  onTestFinished(() => ingress.stop());
  return { ingress, socketPath };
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
