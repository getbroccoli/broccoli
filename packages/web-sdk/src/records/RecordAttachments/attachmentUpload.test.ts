import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  sendAttachment,
  UPLOAD_ABORTED,
  uploadOutcomeOf,
  uploadRowsReducer,
} from "./attachmentUpload";

it("returns the attachment from a successful upload", () => {
  const attachment = { id: "a1", name: "shot.png", mimeType: "image/png", url: "/files/a1" };

  expect(uploadOutcomeOf(201, JSON.stringify({ attachment }))).toEqual({ attachment });
});

it("returns the server's refusal code", () => {
  expect(uploadOutcomeOf(413, '{"code":"too_large"}')).toEqual({ refusal: "too_large" });
});

it("returns an empty refusal code for a non-JSON body", () => {
  expect(uploadOutcomeOf(503, "Service unavailable")).toEqual({ refusal: "" });
});

const report = new File(["report"], "Costs & fees.pdf");
const notes = new File(["notes"], "notes.txt");
const reportRow = { id: "report", file: report, percent: 0, failure: null };
const notesRow = { id: "notes", file: notes, percent: 0, failure: null };

let request: FakeXMLHttpRequest;

beforeEach(() => {
  request = new FakeXMLHttpRequest();
  vi.stubGlobal(
    "XMLHttpRequest",
    vi.fn(function () {
      return request;
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("posts the file to the upload route with the record type, record id and file name", () => {
  sendAttachment(report, "issue", "issue-1", vi.fn());

  const [method, target] = request.open.mock.calls[0]!;
  const url = new URL(target, "https://example.com");
  expect(method).toBe("POST");
  expect(url.pathname).toBe("/api/record-attachments");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    recordType: "issue",
    recordId: "issue-1",
    name: report.name,
  });
  expect(request.send.mock.calls[0]?.[0]).toBe(report);
});

it("reports progress as a rounded percent", () => {
  const onProgress = vi.fn();
  sendAttachment(report, "issue", "issue-1", onProgress);

  request.upload.onprogress?.({ lengthComputable: true, loaded: 2, total: 3 });

  expect(onProgress).toHaveBeenCalledWith(67);
});

it("skips progress when the total is unknown", () => {
  const onProgress = vi.fn();
  sendAttachment(report, "issue", "issue-1", onProgress);

  request.upload.onprogress?.({ lengthComputable: false, loaded: 2, total: 0 });

  expect(onProgress).not.toHaveBeenCalled();
});

it("resolves the refusal code when the server refuses the file", async () => {
  const { result } = sendAttachment(report, "issue", "issue-1", vi.fn());

  request.status = 413;
  request.responseText = '{"code":"too_large"}';
  request.onload?.();

  await expect(result).resolves.toBe("too_large");
});

it("resolves an empty string on a refusal without a JSON body", async () => {
  const { result } = sendAttachment(report, "issue", "issue-1", vi.fn());

  request.status = 503;
  request.responseText = "Service unavailable";
  request.onload?.();

  await expect(result).resolves.toBe("");
});

it("resolves an empty string on a network error", async () => {
  const { result } = sendAttachment(report, "issue", "issue-1", vi.fn());

  request.onerror?.();

  await expect(result).resolves.toBe("");
});

it("aborts the request and resolves UPLOAD_ABORTED on cancellation", async () => {
  const { cancel, result } = sendAttachment(report, "issue", "issue-1", vi.fn());

  cancel();

  expect(request.abort).toHaveBeenCalledOnce();
  await expect(result).resolves.toBe(UPLOAD_ABORTED);
});

it("adds a picked file at zero percent with no failure", () => {
  const rows = uploadRowsReducer([], { type: "add", id: "report", file: report });

  expect(rows).toEqual([reportRow]);
});

it("appends a separate row for each picked file", () => {
  const rows = uploadRowsReducer([reportRow], { type: "add", id: "notes", file: notes });

  expect(rows).toEqual([reportRow, notesRow]);
});

it("updates progress only for the matching row", () => {
  const rows = uploadRowsReducer([reportRow, notesRow], {
    type: "progress",
    id: "notes",
    percent: 42,
  });

  expect(rows).toEqual([reportRow, { ...notesRow, percent: 42 }]);
});

it("sets the refusal reason on the failed row", () => {
  const rows = uploadRowsReducer([reportRow, notesRow], {
    type: "fail",
    id: "notes",
    code: "too_large",
  });

  expect(rows).toEqual([reportRow, { ...notesRow, failure: "too_large" }]);
});

it("clears the failure and resets progress on retry", () => {
  const failed = { ...notesRow, percent: 75, failure: "too_large" };

  const rows = uploadRowsReducer([reportRow, failed], { type: "retry", id: "notes" });

  expect(rows).toEqual([reportRow, notesRow]);
});

it("removes only the matching row", () => {
  const rows = uploadRowsReducer([reportRow, notesRow], { type: "remove", id: "notes" });

  expect(rows).toEqual([reportRow]);
});

it.for([
  { type: "progress", id: "missing", percent: 42 },
  { type: "fail", id: "missing", code: "too_large" },
  { type: "retry", id: "missing" },
  { type: "remove", id: "missing" },
] as const)("leaves rows unchanged on $type for an unknown id", (action) => {
  const rows = uploadRowsReducer([reportRow], action);

  expect(rows).toEqual([reportRow]);
});

class FakeXMLHttpRequest {
  upload: {
    onprogress?: (event: Pick<ProgressEvent, "loaded" | "total" | "lengthComputable">) => void;
  } = {};
  status = 0;
  responseText = "";
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  open = vi.fn<(method: string, url: string) => void>();
  send = vi.fn<(file: File) => void>();
  abort = vi.fn(() => this.onabort?.());
}
