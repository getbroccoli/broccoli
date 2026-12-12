import type { PageFieldError } from "./pageCall";

/** What a field that saves as you go shows of its newest save, numbered by its call. */
export type FieldSave =
  | { status: "idle" }
  | { status: "saving"; call: number }
  | { status: "refused"; call: number; reason: string };

/** What happened to a field's save: a call started or ended, or the person undid a refusal. */
export type FieldSaveEvent =
  | { type: "started"; call: number }
  | { type: "saved"; call: number }
  | { type: "refused"; call: number; reason: string }
  | { type: "untracked"; call: number }
  | { type: "undone" };

/** A field's save after an event; only the newest call's events change it, so a late answer never wins. */
export function nextFieldSave(save: FieldSave, event: FieldSaveEvent): FieldSave {
  switch (event.type) {
    case "started":
      return { status: "saving", call: event.call };
    case "saved":
    case "refused":
    case "untracked":
      return save.status === "saving" && save.call === event.call ? endedSave(event) : save;
    case "undone":
      return save.status === "refused" ? { status: "idle" } : save;
  }
}

/** Each field's save, by field name; a field without one is idle. */
export type FieldSaves = ReadonlyMap<string, FieldSave>;

/** A field's save event, naming the field it changes. */
export type NamedFieldSaveEvent = FieldSaveEvent & { field: string };

/** Each field's save after one field's event, leaving the other fields' saves alone. */
export function nextFieldSaves(
  saves: FieldSaves,
  { field, ...event }: NamedFieldSaveEvent,
): FieldSaves {
  const next = new Map(saves);
  const save = nextFieldSave(saves.get(field) ?? { status: "idle" }, event);
  if (save.status === "idle") next.delete(field);
  else next.set(field, save);
  return next;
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

/** The save a call's own ending leaves: its refusal, else nothing to show. */
function endedSave(
  event: Extract<FieldSaveEvent, { type: "saved" | "refused" | "untracked" }>,
): FieldSave {
  return event.type === "refused"
    ? { status: "refused", call: event.call, reason: event.reason }
    : { status: "idle" };
}
