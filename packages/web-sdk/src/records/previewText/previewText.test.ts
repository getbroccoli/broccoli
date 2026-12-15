import { afterEach, expect, it, vi } from "vitest";

import {
  fitsPreviewSize,
  isMarkdownMimeType,
  MAX_PREVIEW_BYTES,
  readPreviewText,
} from "./previewText";

afterEach(() => vi.unstubAllGlobals());

it.for(["text/markdown", "text/markdown; charset=utf-8", " TEXT/MARKDOWN ; charset=UTF-8 "])(
  "accepts the Markdown type %j",
  (mimeType) => {
    expect(isMarkdownMimeType(mimeType)).toBe(true);
  },
);

it.for(["text/plain", "application/pdf", "text/markdownish", ""])(
  "rejects the type %j",
  (mimeType) => {
    expect(isMarkdownMimeType(mimeType)).toBe(false);
  },
);

it("accepts a file at the 256 KB preview limit", () => {
  expect(fitsPreviewSize(0)).toBe(true);
  expect(fitsPreviewSize(MAX_PREVIEW_BYTES)).toBe(true);
  expect(MAX_PREVIEW_BYTES).toBe(256 * 1024);
});

it("refuses a file one byte over the preview limit", () => {
  expect(fitsPreviewSize(MAX_PREVIEW_BYTES + 1)).toBe(false);
});

it("reads a response of exactly the preview limit", async () => {
  const body = "a".repeat(MAX_PREVIEW_BYTES);
  const fetchMock = stubFetch(new Response(body, { status: 200 }));
  const controller = new AbortController();

  const text = await readPreviewText("/files/notes.md", controller.signal);

  expect(text).toBe(body);
  expect(fetchMock).toHaveBeenCalledWith("/files/notes.md", {
    signal: controller.signal,
    credentials: "same-origin",
    cache: "no-store",
  });
});

it("returns null and cancels a streamed response one byte over the preview limit", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(MAX_PREVIEW_BYTES));
      controller.enqueue(new Uint8Array(1));
    },
    cancel() {
      cancelled = true;
    },
  });
  stubFetch(new Response(stream, { status: 200 }));

  const text = await readPreviewText("/files/big.md", new AbortController().signal);

  expect(text).toBeNull();
  expect(cancelled).toBe(true);
});

it("returns null when the streamed response's cancellation rejects", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(MAX_PREVIEW_BYTES));
      controller.enqueue(new Uint8Array(1));
    },
    cancel() {
      cancelled = true;
      return Promise.reject(new Error("cancel failed"));
    },
  });
  stubFetch(new Response(stream, { status: 200 }));

  const text = await readPreviewText("/files/big.md", new AbortController().signal);

  expect(text).toBeNull();
  expect(cancelled).toBe(true);
});

it("returns null for a content-length header over the preview limit without reading the body", async () => {
  const response = new Response("a".repeat(MAX_PREVIEW_BYTES + 1), {
    status: 200,
    headers: { "content-length": String(MAX_PREVIEW_BYTES + 1) },
  });
  const getReader = vi.spyOn(response.body!, "getReader");
  stubFetch(response);

  const text = await readPreviewText("/files/big.md", new AbortController().signal);

  expect(text).toBeNull();
  expect(getReader).not.toHaveBeenCalled();
});

it("returns null when the content-length response's body cancellation rejects", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    cancel() {
      cancelled = true;
      return Promise.reject(new Error("cancel failed"));
    },
  });
  const response = new Response(stream, {
    status: 200,
    headers: { "content-length": String(MAX_PREVIEW_BYTES + 1) },
  });
  const getReader = vi.spyOn(response.body!, "getReader");
  stubFetch(response);

  const text = await readPreviewText("/files/big.md", new AbortController().signal);

  expect(text).toBeNull();
  expect(cancelled).toBe(true);
  expect(getReader).not.toHaveBeenCalled();
});

it("returns null and cancels the response body when the response is not ok", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    cancel() {
      cancelled = true;
    },
  });
  stubFetch(new Response(stream, { status: 500 }));

  const text = await readPreviewText("/files/missing.md", new AbortController().signal);

  expect(text).toBeNull();
  expect(cancelled).toBe(true);
});

it("returns null when the non-ok response's body cancellation rejects", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    cancel() {
      cancelled = true;
      return Promise.reject(new Error("cancel failed"));
    },
  });
  stubFetch(new Response(stream, { status: 500 }));

  const text = await readPreviewText("/files/missing.md", new AbortController().signal);

  expect(text).toBeNull();
  expect(cancelled).toBe(true);
});

function stubFetch(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
