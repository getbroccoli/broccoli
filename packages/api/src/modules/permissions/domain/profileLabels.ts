import { invalidInput } from "@getbroccoli/sdk";
import type {
  BuiltInProfile,
  PermissionProfile,
  ProfileDefinitions,
} from "@getbroccoli/sdk/security";

/** The names the built-in profiles show, which their definitions in code leave out. */
const BUILT_IN_LABELS: Record<BuiltInProfile, string> = {
  EMPLOYEE: "Employee",
  ADMIN: "Admin",
  OWNER: "Owner",
};

/** The label a profile shows: its own, a built-in's name, else its stable key. */
export function definedLabel(key: PermissionProfile, label: string | undefined): string {
  return label ?? BUILT_IN_LABELS[key as BuiltInProfile] ?? key;
}

/** Refuses a label a built-in or module profile has, ignoring case; custom labels clash in the database. */
export function assertProfileLabelAvailable(definitions: ProfileDefinitions, label: string): void {
  if (label.length === 0) {
    throw invalidInput([{ field: "label", code: "required" }]);
  }
  const wanted = label.toLowerCase();
  const taken = Object.entries(definitions).some(
    ([key, definition]) =>
      definition !== undefined && definedLabel(key, definition.label).toLowerCase() === wanted,
  );
  if (taken) {
    throw invalidInput([{ field: "label", code: "taken" }]);
  }
}

/** The first available name for a copy of `label`, counting a numbered suffix when it is taken. */
export function nextCopyLabel(label: string, taken: ReadonlySet<string>): string {
  const base = `${label} copy`;
  if (!taken.has(base.toLowerCase())) return base;
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base} ${suffix}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}
