import { type PagePropsOf, SETTINGS_FIELDS } from "./pageCatalog";
import type { PageActionBinding } from "./parsePageSpec";

/** Why a form is refused: a hint without its field, a save its bindings don't match, or several fields saved by one call. */
export function recordFormProblem(
  { fields, hints, save }: PagePropsOf<"RecordForm">,
  bindings: Record<string, PageActionBinding>,
): string | null {
  const hinted = Object.keys(hints ?? {}).find(
    (name) => name === SETTINGS_FIELDS || !fields.includes(name),
  );
  if (hinted !== undefined) return `gives a hint for ${hinted}, which is not one of its fields.`;
  if (save === "on_button" && bindings.change)
    return 'A RecordForm with save "on_button" saves with its Save button, so it binds save, not change.';
  if (save !== "on_button" && bindings.save)
    return 'A RecordForm binds save only with save "on_button".';
  if (save === "as_you_go" && !bindings.change)
    return 'A RecordForm with save "as_you_go" needs on.change: saveField on an app page, or call for one computed field.';
  const several = fields.length > 1 || fields.includes(SETTINGS_FIELDS);
  if (several && bindings.change?.action === "call")
    return "saves each change, so it holds one field.";
  return null;
}
