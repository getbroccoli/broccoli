import { PayloadFailure } from "@getbroccoli/web-sdk/data";

/** The sentence to show for a page action's refusal, or `fallback` for anything else. */
export function actionMessage(error: unknown, fallback: string): string {
  if (!(error instanceof PayloadFailure)) return fallback;
  return readMessage(error.payloadError) ?? fallback;
}

function readMessage(payload: unknown): string | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  const fields = "fields" in payload && Array.isArray(payload.fields) ? payload.fields : [];
  for (const field of fields) {
    if (isMessage(field)) return field.message;
  }
  return "message" in payload && typeof payload.message === "string" ? payload.message : undefined;
}

function isMessage(field: unknown): field is { message: string } {
  return (
    typeof field === "object" &&
    field !== null &&
    "message" in field &&
    typeof field.message === "string" &&
    field.message !== ""
  );
}
