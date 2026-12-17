import { z } from "zod";
import { DecisionsError } from "@getbroccoli/sdk/ai";
import type { ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";

import { urlUnder } from "../../utils";
import { BROCCOLI_CLIENT_HEADERS, createBroccoliAiSession, type BroccoliAiTokenStore } from "../ai";

/** One receipt's bytes and the category names the model may answer with. */
export interface ReceiptReadRequest {
  bytes: Buffer;
  categoryNames: readonly string[];
}

/** Reads receipts through Broccoli AI, choosing the source of the moment on each call. */
export interface ReceiptReadingClient {
  /** Reads one receipt, or says why it could not; never rejects for a refusal or outage. */
  readReceipt(request: ReceiptReadRequest): Promise<ReceiptReadResult>;
}

/** Where one receipt request goes, and as whom. */
export type ReceiptSource =
  | { kind: "broccoli_ai"; url: string }
  | { kind: "broccoli_ai_instance"; url: string; credential: string };

// shortcut: one timeout for every install; a receipt may take as long as the service's model call.
const RECEIPT_READ_TIMEOUT_MS = 150_000;

export function createReceiptReadingClient({
  readSource,
  tokens,
  timeoutMs = RECEIPT_READ_TIMEOUT_MS,
}: {
  /** The source receipts are read through now; null when this workspace cannot read them. */
  readSource: () => Promise<ReceiptSource | null>;
  /** The install's free Broccoli AI token, issued on first use. */
  tokens: BroccoliAiTokenStore;
  timeoutMs?: number;
}): ReceiptReadingClient {
  const session = createBroccoliAiSession(tokens);
  const post = (source: ReceiptSource, credential: string, request: ReceiptReadRequest) =>
    postReceipt({
      url: source.url,
      credential,
      mimeType: receiptMimeTypeOf(request.bytes)!,
      bytes: request.bytes,
      categoryNames: request.categoryNames,
      timeoutMs,
    });
  return {
    readReceipt: async (request) => {
      if (receiptMimeTypeOf(request.bytes) === undefined) {
        return { status: "failed", reason: "refused" };
      }
      const source = await readSource();
      if (source === null) {
        return { status: "failed", reason: "unavailable" };
      }
      try {
        const reading =
          source.kind === "broccoli_ai_instance"
            ? await post(source, source.credential, request)
            : await session.send(
                source.url,
                (token) => post(source, token, request),
                (error) => error instanceof ReceiptUnauthorizedError,
              );
        return { status: "read", reading };
      } catch (error) {
        return { status: "failed", reason: failedReasonOf(error) };
      }
    },
  };
}

type ReceiptMime = "image/jpeg" | "image/png" | "image/heic" | "image/heif" | "application/pdf";

/** The file type from its bytes, as the receipt service reads it; undefined for any other type. */
function receiptMimeTypeOf(bytes: Buffer): ReceiptMime | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= PNG_SIGNATURE.length &&
    bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)
  ) {
    return "image/png";
  }
  if (bytes.length >= 12 && bytes.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = bytes.subarray(8, 12).toString("latin1");
    if (HEIC_BRANDS.has(brand)) return "image/heic";
    if (HEIF_BRANDS.has(brand)) return "image/heif";
  }
  if (bytes.length >= 5 && bytes.subarray(0, 5).toString("latin1") === "%PDF-") {
    return "application/pdf";
  }
  return undefined;
}

const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"]);
const HEIF_BRANDS = new Set(["mif1", "msf1"]);

interface PostReceipt {
  url: string;
  credential: string;
  mimeType: ReceiptMime;
  bytes: Buffer;
  categoryNames: readonly string[];
  timeoutMs: number;
}

async function postReceipt({
  url,
  credential,
  mimeType,
  bytes,
  categoryNames,
  timeoutMs,
}: PostReceipt): Promise<ReceiptReading> {
  const response = await sendReceipt({
    url,
    credential,
    mimeType,
    bytes,
    categoryNames,
    timeoutMs,
  });
  if (response.status === 401) {
    await discard(response);
    throw new ReceiptUnauthorizedError();
  }
  if (!response.ok) {
    await discard(response);
    throw isClientRefusal(response.status)
      ? new ReceiptRefusalError()
      : new ReceiptUnreachableError();
  }
  const reading = receiptReadingSchema.safeParse(await readJson(response));
  if (!reading.success) {
    throw new ReceiptUnreachableError();
  }
  return reading.data;
}

async function sendReceipt({
  url,
  credential,
  mimeType,
  bytes,
  categoryNames,
  timeoutMs,
}: PostReceipt): Promise<Response> {
  try {
    return await fetch(urlUnder(url, "v1/receipts"), {
      method: "POST",
      headers: {
        ...BROCCOLI_CLIENT_HEADERS,
        authorization: `Bearer ${credential}`,
        "content-type": mimeType,
        "x-broccoli-receipt-categories": Buffer.from(
          JSON.stringify(categoryNames),
          "utf8",
        ).toString("base64url"),
      },
      body: bytes,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ReceiptUnreachableError();
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ReceiptUnreachableError();
  }
}

async function discard(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => {});
}

function isClientRefusal(status: number): boolean {
  return status >= 400 && status < 500;
}

function failedReasonOf(error: unknown): "refused" | "unreachable" {
  if (error instanceof ReceiptRefusalError) {
    return "refused";
  }
  if (error instanceof DecisionsError) {
    return error.retryable ? "unreachable" : "refused";
  }
  return "unreachable";
}

class ReceiptRefusalError extends Error {}

class ReceiptUnauthorizedError extends ReceiptRefusalError {}

class ReceiptUnreachableError extends Error {}

const unreadReasonSchema = z.enum(["missing", "illegible", "unknown"]);

const confidenceSchema = z.number().finite().min(0).max(1);

const receiptFieldSchema = z.union([
  z.object({ value: z.string(), confidence: confidenceSchema }).strict(),
  z.object({ unread: unreadReasonSchema }).strict(),
]);

const receiptItemSchema = z.object({ description: z.string(), amount: z.string() }).strict();

const receiptItemsSchema = z.union([
  z.object({ value: z.array(receiptItemSchema).min(1), confidence: confidenceSchema }).strict(),
  z.object({ unread: unreadReasonSchema }).strict(),
]);

const receiptReadingSchema = z
  .object({
    merchant: receiptFieldSchema,
    date: receiptFieldSchema,
    total: receiptFieldSchema,
    currency: receiptFieldSchema,
    net: receiptFieldSchema,
    vatAmount: receiptFieldSchema,
    vatRate: receiptFieldSchema,
    tip: receiptFieldSchema,
    discount: receiptFieldSchema,
    receiptNumber: receiptFieldSchema,
    country: receiptFieldSchema,
    categoryName: receiptFieldSchema,
    items: receiptItemsSchema,
  })
  .strict();
