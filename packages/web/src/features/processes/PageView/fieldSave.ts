import type { PageFieldError } from "./pageCall";

/** What a field that saves as you go shows of its newest save, numbered by its call. */
export type FieldSave =
  | { status: "idle" }
  | { status: "saving"; call: number }
  | { status: "saved"; call: number }
  | { status: "refused"; call: number; reason: string };

/** What happened to a field's save: a call started or ended, "Saved" faded, or the person undid a refusal. */
export type FieldSaveEvent =
  | { type: "started"; call: number }
  | { type: "saved"; call: number }
  | { type: "refused"; call: number; reason: string }
  | { type: "untracked"; call: number }
  | { type: "faded"; call: number }
  | { type: "undone" };

/** How long a field shows "Saved" after its save, so the person sees it without it staying. */
export const SAVED_FOR_MS = 2000;

/** A field's save after an event; only the newest call's events change it, so a late answer never wins. */
export function nextFieldSave(save: FieldSave, event: FieldSaveEvent): FieldSave {
  switch (event.type) {
    case "started":
      return { status: "saving", call: event.call };
    case "saved":
    case "refused":
    case "untracked":
      return save.status === "saving" && save.call === event.call ? endedSave(event) : save;
    case "faded":
      return save.status === "saved" && save.call === event.call ? { status: "idle" } : save;
    case "undone":
      return save.status === "refused" ? { status: "idle" } : save;
  }
}

/** Why a field was refused: the error naming it, described, or else the refusal's own reason. */
export function reasonUnder(
  name: string,
  outcome: { reason: string; fieldErrors: readonly PageFieldError[] },
  describe: (error: PageFieldError) => string,
): string {
  const named = outcome.fieldErrors.find((error) => error.field === name);
  return named ? describe(named) : outcome.reason;
}

/** The save a call's own ending leaves. */
function endedSave(
  event: Extract<FieldSaveEvent, { type: "saved" | "refused" | "untracked" }>,
): FieldSave {
  if (event.type === "saved") return { status: "saved", call: event.call };
  if (event.type === "refused")
    return { status: "refused", call: event.call, reason: event.reason };
  return { status: "idle" };
}
