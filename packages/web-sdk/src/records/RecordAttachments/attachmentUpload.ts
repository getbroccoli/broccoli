/** The code an upload's result carries when the viewer cancelled it. */
export const UPLOAD_ABORTED = "aborted";

/** One running upload: the file, how far it got, and its refusal code once it failed. */
export type UploadRow = {
  id: string;
  file: File;
  percent: number;
  failure: string | null;
};

export type UploadAction =
  | { type: "add"; id: string; file: File }
  | { type: "progress"; id: string; percent: number }
  | { type: "fail"; id: string; code: string }
  | { type: "retry"; id: string }
  | { type: "remove"; id: string };

/** The uploads the record's attachment section shows; an action for an unknown id changes nothing. */
export function uploadRowsReducer(rows: UploadRow[], action: UploadAction): UploadRow[] {
  switch (action.type) {
    case "add":
      return [...rows, { id: action.id, file: action.file, percent: 0, failure: null }];
    case "progress":
      return rows.map((row) => (row.id === action.id ? { ...row, percent: action.percent } : row));
    case "fail":
      return rows.map((row) => (row.id === action.id ? { ...row, failure: action.code } : row));
    case "retry":
      return rows.map((row) =>
        row.id === action.id ? { ...row, percent: 0, failure: null } : row,
      );
    case "remove":
      return rows.filter((row) => row.id !== action.id);
  }
}

type StoredAttachment = { id: string; name: string; url: string; mimeType: string };

/**
 * Posts the file to the upload route and reports its progress. The result is the stored file, the
 * route's refusal code, an empty code on a network error, or `UPLOAD_ABORTED` after `cancel()`.
 */
export function sendAttachment(
  file: File,
  recordType: string,
  recordId: string,
  onProgress?: (percent: number) => void,
): { result: Promise<StoredAttachment | string>; cancel: () => void } {
  const query = new URLSearchParams({ recordType, recordId, name: file.name });
  const request = new XMLHttpRequest();
  request.open("POST", `/api/record-attachments?${query.toString()}`);
  const result = new Promise<StoredAttachment | string>((resolve) => {
    request.onload = () => {
      const outcome = uploadOutcomeOf(request.status, request.responseText);
      resolve("attachment" in outcome ? outcome.attachment : outcome.refusal);
    };
    request.onerror = () => resolve("");
    request.onabort = () => resolve(UPLOAD_ABORTED);
    if (onProgress) {
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
      };
    }
  });
  request.send(file);
  return { result, cancel: () => request.abort() };
}

/** The stored attachment or the refusal answered by the upload route. */
export function uploadOutcomeOf(
  status: number,
  body: string,
): { attachment: StoredAttachment } | { refusal: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { refusal: "" };
  }
  if (typeof parsed !== "object" || parsed === null) return { refusal: "" };
  if (status === 201 && "attachment" in parsed) {
    const attachment = parsed.attachment;
    if (typeof attachment === "object" && attachment !== null) {
      const { id, name, url, mimeType } = attachment as Partial<StoredAttachment>;
      if (
        typeof id === "string" &&
        typeof name === "string" &&
        typeof url === "string" &&
        typeof mimeType === "string"
      )
        return { attachment: { id, name, url, mimeType } };
    }
  }
  return { refusal: "code" in parsed && typeof parsed.code === "string" ? parsed.code : "" };
}
