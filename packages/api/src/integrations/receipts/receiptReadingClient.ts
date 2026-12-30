import { z } from "zod";
import { DecisionsError } from "@getbroccoli/sdk/ai";
import type { ReceiptReadResult, ReceiptReading } from "@getbroccoli/sdk/files";

import { parseJson, readText, urlUnder } from "../../utils";
import { BROCCOLI_CLIENT_HEADERS, type BroccoliAiSession } from "../ai";

/** One receipt's bytes and the category names the model may answer with. */
export interface ReceiptReadRequest {
  bytes: Buffer;
  categoryNames: readonly string[];
}

/** Reads receipts through Broccoli AI, choosing the source of the moment on each call. */
export interface ReceiptReadingClient {
  /** Reads one receipt, or says why it could not; source lookup failures reject so a job retries. */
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
  session,
  timeoutMs = RECEIPT_READ_TIMEOUT_MS,
}: {
  /** The source receipts are read through now; null when this workspace cannot read them. */
  readSource: () => Promise<ReceiptSource | null>;
  /** The install's shared Broccoli AI token session, also used by AI decisions. */
  session: BroccoliAiSession;
  timeoutMs?: number;
}): ReceiptReadingClient {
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

/** Far above one receipt's fields and lines. */
const MAX_READING_BYTES = 1024 * 1024;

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
  const body = await readText(response, MAX_READING_BYTES).catch(() => "");
  const reading = receiptReadingSchema.safeParse(parseJson(body));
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
        // The relay returns the boxes of the values it read only when asked.
        "x-broccoli-receipt-highlights": "1",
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
  z.object({ value: z.array(receiptItemSchema), confidence: confidenceSchema }).strict(),
  z.object({ unread: unreadReasonSchema }).strict(),
]);

const fractionSchema = z.number().finite().min(0).max(1);

const placeSchema = z.object({
  page: z.number().int().min(0),
  box: z.tuple([fractionSchema, fractionSchema, fractionSchema, fractionSchema]),
});

const fieldHighlightSchema = placeSchema
  .extend({ field: z.enum(["merchant", "date", "total", "vat", "currency"]) })
  .strict();

/** The service lists items among the fields: `{ field: "item", item: 0, page, box }`. */
const itemHighlightSchema = placeSchema
  .extend({ field: z.literal("item"), item: z.number().int().min(0) })
  .strict()
  .transform(({ item, page, box }) => ({ item, page, box }));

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
    highlights: z.array(z.unknown()).optional(),
  })
  .strict()
  .transform(({ highlights, ...reading }) => {
    if (!highlights) return reading;
    const itemHighlights = validOnly(itemHighlightSchema, highlights);
    return {
      ...reading,
      highlights: validOnly(fieldHighlightSchema, highlights),
      ...(itemHighlights.length > 0 ? { itemHighlights } : {}),
    };
  });

/** A wrong box only loses that box: the reading itself stays usable. */
function validOnly<T>(schema: z.ZodType<T>, entries: readonly unknown[]): T[] {
  return entries.flatMap((entry) => {
    const parsed = schema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}
