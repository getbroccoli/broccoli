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

/**
 * Posts the file to the upload route and reports its progress; the result holds `null` once
 * stored, the route's refusal code, `""` on a network error, or `UPLOAD_ABORTED` after `cancel()`.
 */
export function sendAttachment(
  file: File,
  recordType: string,
  recordId: string,
  onProgress: (percent: number) => void,
): { result: Promise<string | null>; cancel: () => void } {
  const query = new URLSearchParams({ recordType, recordId, name: file.name });
  const request = new XMLHttpRequest();
  request.open("POST", `/api/record-attachments?${query.toString()}`);
  const result = new Promise<string | null>((resolve) => {
    request.onload = () =>
      resolve(isStored(request.status) ? null : refusalCodeOf(request.responseText));
    request.onerror = () => resolve("");
    request.onabort = () => resolve(UPLOAD_ABORTED);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
  });
  request.send(file);
  return { result, cancel: () => request.abort() };
}

function isStored(status: number): boolean {
  return status >= 200 && status < 300;
}

/** The refusal code a failed response carries, or "" when its body is not JSON or has none. */
function refusalCodeOf(body: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return "";
  }
  if (typeof parsed !== "object" || parsed === null) return "";
  const { code } = parsed as { code?: unknown };
  return typeof code === "string" ? code : "";
}
