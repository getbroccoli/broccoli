/** What closing a new expense dialog does: nothing to keep, keep a draft, or ask before dropping what a draft can't keep. */
export type CloseOutcome = "nothing" | "draft" | "ask";

export function closeOutcome({
  changed,
  valid,
}: {
  changed: boolean;
  valid: boolean;
}): CloseOutcome {
  if (!changed) return "nothing";
  return valid ? "draft" : "ask";
}
