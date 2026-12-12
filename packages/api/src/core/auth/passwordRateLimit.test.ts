import { once } from "node:events";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { expect, it, onTestFinished, vi } from "vitest";

import { passwordRateLimit } from "./passwordRateLimit";

const SIGN_IN = "/api/auth/sign-in/email";
const FIRST_CLIENT = "203.0.113.7";
const SECOND_CLIENT = "198.51.100.9";

it("allows ten password attempts per minute from one address", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const post = await passwordApi("self_hosted");
  await acceptedAttempts(10, () => post(SIGN_IN));

  vi.advanceTimersByTime(59_999);
  expect(await post(SIGN_IN)).toBe(429);
  vi.advanceTimersByTime(1);
  expect(await post(SIGN_IN)).toBe(200);
});

it.each([
  "/api/auth/./sign-in/email",
  "/api/auth/reset-password",
  "/api/auth/change-password",
  "/api/auth/change-email",
  "/api/auth/verify-password",
])("counts %s toward the same password limit as sign-in", async (path) => {
  const post = await passwordApi("self_hosted");
  await acceptedAttempts(10, () => post(SIGN_IN));

  expect(await post(path)).toBe(429);
});

it("leaves session reads available after reaching the password limit", async () => {
  const post = await passwordApi("self_hosted");
  await acceptedAttempts(10, () => post(SIGN_IN));

  expect(await post("/api/auth/get-session")).toBe(200);
});

it("ignores the forwarded address on a direct self-hosted connection", async () => {
  const post = await passwordApi("self_hosted");
  await acceptedAttempts(10, () => post(SIGN_IN, { "x-forwarded-for": FIRST_CLIENT }));

  expect(await post(SIGN_IN, { "x-forwarded-for": SECOND_CLIENT })).toBe(429);
});

it("counts forwarded clients apart behind a configured self-hosted proxy", async () => {
  const post = await passwordApi("self_hosted", "loopback");
  const first = { "x-forwarded-for": FIRST_CLIENT };
  await acceptedAttempts(10, () => post(SIGN_IN, first));

  expect(await post(SIGN_IN, first)).toBe(429);
  expect(await post(SIGN_IN, { "x-forwarded-for": SECOND_CLIENT })).toBe(200);
});

it.each([
  ["IPv4 address", FIRST_CLIENT, FIRST_CLIENT, SECOND_CLIENT],
  ["IPv6 /64", "2001:db8:1:1::1", "2001:db8:1:1::2", "2001:db8:1:2::1"],
])("counts managed clients per %s", async (_kind, first, sameBucket, otherBucket) => {
  const post = await passwordApi("managed");
  const attempt = (address: string) => post(SIGN_IN, { "x-broccoli-client-addr": address });
  await acceptedAttempts(10, () => attempt(first));

  expect(await attempt(sameBucket)).toBe(429);
  expect(await attempt(otherBucket)).toBe(200);
});

it("shares 300 attempts when the managed ingress supplies no usable address", async () => {
  const post = await passwordApi("managed");
  await acceptedAttempts(300, () => post(SIGN_IN));

  expect(await post(SIGN_IN)).toBe(429);
  expect(await post(SIGN_IN, { "x-broccoli-client-addr": "unknown" })).toBe(429);
});

async function acceptedAttempts(count: number, attempt: () => Promise<number>) {
  for (let i = 0; i < count; i += 1) expect(await attempt()).toBe(200);
}

async function passwordApi(mode: Parameters<typeof passwordRateLimit>[0], trustedProxy?: string) {
  const app = express();
  if (trustedProxy) app.set("trust proxy", trustedProxy);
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
  return (path: string, headers: Record<string, string> = {}) => post(port, path, headers);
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
