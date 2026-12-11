import { once } from "node:events";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { expect, it, onTestFinished } from "vitest";

import { passwordRateLimit } from "./passwordRateLimit";

const SIGN_IN = "/api/auth/sign-in/email";
const OTHER_SESSION = "/api/auth/get-session";
const FORWARDED = "203.0.113.7";
const OTHER_CLIENT = "198.51.100.9";

it("refuses the eleventh password attempt from one address", async () => {
  const api = await passwordApi("self_hosted");

  const statuses = [];
  for (let attempt = 0; attempt < 11; attempt += 1) {
    statuses.push(await api.post(SIGN_IN));
  }

  expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 200, 200, 200, 200, 429]);
});

it("counts a password path written with dot segments", async () => {
  const api = await passwordApi("self_hosted");
  for (let attempt = 0; attempt < 10; attempt += 1) await api.post(SIGN_IN);

  expect(await api.post("/api/auth/./sign-in/email")).toBe(429);
});

it("leaves another auth endpoint alone", async () => {
  const api = await passwordApi("self_hosted");
  for (let attempt = 0; attempt < 10; attempt += 1) await api.post(SIGN_IN);

  expect(await api.post(OTHER_SESSION)).toBe(200);
});

it("counts verify-password attempts", async () => {
  const api = await passwordApi("self_hosted");
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await api.post("/api/auth/verify-password");
  }

  expect(await api.post("/api/auth/verify-password")).toBe(429);
});

it("ignores a forwarded header in a self-hosted instance", async () => {
  const api = await passwordApi("self_hosted");
  const headers = { "x-forwarded-for": FORWARDED };

  const statuses = [];
  for (let attempt = 0; attempt < 11; attempt += 1) {
    statuses.push(await api.post(SIGN_IN, headers));
  }

  expect(statuses.at(-1)).toBe(429);
});

it("counts clients apart behind a trusted proxy", async () => {
  const api = await passwordApi("self_hosted", { trustProxy: true });
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await api.post(SIGN_IN, { "x-forwarded-for": FORWARDED });
  }

  expect(await api.post(SIGN_IN, { "x-forwarded-for": FORWARDED })).toBe(429);
  expect(await api.post(SIGN_IN, { "x-forwarded-for": OTHER_CLIENT })).toBe(200);
});

it("counts managed clients apart by the ingress address", async () => {
  const api = await passwordApi("managed");
  for (let attempt = 0; attempt < 10; attempt += 1) {
    await api.post(SIGN_IN, { "x-broccoli-client-addr": FORWARDED });
  }

  expect(await api.post(SIGN_IN, { "x-broccoli-client-addr": FORWARDED })).toBe(429);
  expect(await api.post(SIGN_IN, { "x-broccoli-client-addr": OTHER_CLIENT })).toBe(200);
});

it("shares one managed bucket when the ingress names no address", async () => {
  const api = await passwordApi("managed");
  for (let attempt = 0; attempt < 300; attempt += 1) await api.post(SIGN_IN);

  expect(await api.post(SIGN_IN)).toBe(429);
});

type PasswordMode = Parameters<typeof passwordRateLimit>[0];

/** An app with the password limiter and a terminal handler that answers 200. */
async function passwordApi(mode: PasswordMode, { trustProxy = false } = {}) {
  const app = express();
  if (trustProxy) app.set("trust proxy", true);
  app.use(passwordRateLimit(mode));
  app.post("/api/auth/{*path}", (_request, response) => {
    response.sendStatus(200);
  });
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  onTestFinished(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );
  const { port } = server.address() as AddressInfo;
  return {
    post: (path: string, headers: Record<string, string> = {}) => post(port, path, headers),
  };
}

/** A POST whose path reaches Express unchanged, so `/./` counts as written. */
function post(port: number, path: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: "127.0.0.1", port, path, method: "POST", headers }, (response) => {
      response.resume();
      response.on("end", () => resolve(response.statusCode ?? 0));
    });
    sent.on("error", reject);
    sent.end();
  });
}
