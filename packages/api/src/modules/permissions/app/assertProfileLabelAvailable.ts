import { invalidInput } from "@broccoli/sdk";
import type { ProfileDefinitions } from "@broccoli/sdk/security";

import { definedLabel } from "../domain";

/** Refuses a label a built-in or module profile has, ignoring case; custom labels clash in the database. */
export function assertProfileLabelAvailable(base: ProfileDefinitions, label: string): void {
  if (label.length === 0) {
    throw invalidInput([{ field: "label", code: "required" }]);
  }
  const wanted = label.toLowerCase();
  const taken = Object.entries(base).some(
    ([key, definition]) =>
      definition !== undefined && definedLabel(key, definition.label).toLowerCase() === wanted,
  );
  if (taken) {
    throw invalidInput([{ field: "label", code: "taken" }]);
  }
}
