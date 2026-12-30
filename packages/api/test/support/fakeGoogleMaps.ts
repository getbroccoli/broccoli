import type { IncomingHttpHeaders } from "node:http";

import express from "express";
import { onTestFinished } from "vitest";

import { startSimpleHttpServer } from "./simpleHttpServer";

/** Google's answer when it knows the drive. */
export const GOOGLE_FOUND = {
  routes: [{ legs: [{ distanceMeters: 68_076 }] }],
  geocodingResults: { origin: {}, destination: {} },
};

/** Google's Routes API, and Broccoli's relay to it under `/distance`; both give the answer a test sets. Stops when the test ends. */
export async function startFakeGoogleMaps() {
  const fake = {
    answer: { status: 200, body: GOOGLE_FOUND as unknown },
    requests: [] as { path: string; headers: IncomingHttpHeaders; body: unknown }[],
  };
  const app = express();
  app.use(express.json());
  app.post(/.*/, (request, response) => {
    fake.requests.push({ path: request.path, headers: request.headers, body: request.body });
    response.status(fake.answer.status).json(fake.answer.body);
  });
  const server = await startSimpleHttpServer(app);
  onTestFinished(() => server.stop());
  return Object.assign(fake, { url: server.url });
}

/** Google's refusal of a request, with the reason it gives. */
export function googleRefusal(status: number, reason: string) {
  return { status, body: { error: { code: status, details: [{ reason }] } } };
}
