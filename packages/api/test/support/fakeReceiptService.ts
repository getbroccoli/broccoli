import { randomBytes } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";

import express from "express";
import { onTestFinished } from "vitest";
import type { ReceiptReading } from "@getbroccoli/sdk/files";

import { startSimpleHttpServer } from "./simpleHttpServer";

/** A complete receipt reading the fake receipt service answers by default. */
export const DEFAULT_RECEIPT_READING: ReceiptReading = {
  merchant: { value: "Pret A Manger", confidence: 0.99 },
  date: { value: "2026-02-14", confidence: 0.98 },
  total: { value: "12.40", confidence: 0.97 },
  currency: { value: "GBP", confidence: 0.99 },
  net: { value: "10.33", confidence: 0.96 },
  vatAmount: { value: "2.07", confidence: 0.96 },
  vatRate: { value: "20", confidence: 0.95 },
  tip: { unread: "missing" },
  discount: { unread: "missing" },
  receiptNumber: { value: "R-1042", confidence: 0.9 },
  country: { value: "GB", confidence: 0.95 },
  categoryName: { value: "Meals", confidence: 0.9 },
  items: {
    value: [{ description: "Lunch", amount: "12.40" }],
    confidence: 0.9,
  },
};

/**
 * A local stand-in for Broccoli's receipt service: issues free tokens on `/v1/tokens` and
 * answers `/v1/receipts` with a reading or a scripted failure.
 */
export async function startFakeReceiptService() {
  let reading: ReceiptReading = DEFAULT_RECEIPT_READING;
  let rawAnswer: string | null = null;
  let rawTokenAnswer: string | null = null;
  let failure: { status: number; reason: string } | null = null;
  const issuedTokens: string[] = [];
  const validTokens = new Set<string>();
  const acceptedCredentials = new Set<string>();
  const requests: { path: string; headers: IncomingHttpHeaders; body: Buffer }[] = [];
  const app = express();

  app.post("/v1/tokens", express.json(), (request, response) => {
    requests.push({ path: request.path, headers: request.headers, body: Buffer.alloc(0) });
    if (rawTokenAnswer !== null) {
      response.status(200).type("application/json").send(rawTokenAnswer);
      return;
    }
    const token = randomBytes(32).toString("hex");
    issuedTokens.push(token);
    validTokens.add(token);
    response.status(201).json({ token, expires_at: "2099-01-01T00:00:00.000Z" });
  });

  app.post("/v1/receipts", express.raw({ type: () => true }), (request, response) => {
    const body = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    requests.push({ path: request.path, headers: request.headers, body });
    const credential = bearerOf(request.headers.authorization);
    if (!validTokens.has(credential) && !acceptedCredentials.has(credential)) {
      response.status(401).json({
        error: { code: 401, message: "Unknown token.", metadata: { reason: "unknown_token" } },
      });
      return;
    }
    if (failure) {
      response.status(failure.status).json({
        error: {
          code: failure.status,
          message: "Receipt request failed.",
          metadata: { reason: failure.reason },
        },
      });
      return;
    }
    if (rawAnswer !== null) {
      response.status(200).type("application/json").send(rawAnswer);
      return;
    }
    response.status(200).json(reading);
  });

  const server = await startSimpleHttpServer(app);
  onTestFinished(() => server.stop());

  return {
    ...server,
    issuedTokens: () => [...issuedTokens],
    acceptCredential: (credential: string) => {
      acceptedCredentials.add(credential);
    },
    forgetTokens: () => validTokens.clear(),
    httpRequests: () => requests,
    tokenRequests: () => requests.filter(({ path }) => path === "/v1/tokens"),
    receiptRequests: () => requests.filter(({ path }) => path === "/v1/receipts"),
    answer(next: ReceiptReading) {
      reading = next;
      rawAnswer = null;
      failure = null;
    },
    answerRaw(text: string) {
      rawAnswer = text;
      failure = null;
    },
    answerTokenRaw(text: string | null) {
      rawTokenAnswer = text;
    },
    fail(status: number, reason = "scripted_failure") {
      failure = { status, reason };
    },
  };
}

function bearerOf(authorization: string | undefined): string {
  return authorization?.match(/^Bearer (.+)$/)?.[1] ?? "";
}
