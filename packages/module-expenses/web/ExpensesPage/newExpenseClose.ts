/** What closing a new expense dialog does: nothing to keep, keep a draft, or stay to fix the marked fields. */
export type CloseOutcome = "nothing" | "draft" | "stay";

export function closeOutcome({
  changed,
  valid,
}: {
  changed: boolean;
  valid: boolean;
}): CloseOutcome {
  if (!changed) return "nothing";
  return valid ? "draft" : "stay";
}
