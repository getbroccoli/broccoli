import type { FieldChange } from "@getbroccoli/sdk/records";

/** A named place where people work, such as an office or "Remote". */
export interface Location {
  id: string;
  /** Unique, ignoring case and surrounding spaces. */
  name: string;
}

/** Another location already has this name, ignoring case and surrounding spaces. */
export class LocationNameTakenError extends Error {
  constructor() {
    super("Another location already has this name");
    this.name = "LocationNameTakenError";
  }
}

/**
 * The history change of a new location: their ids, with their names as labels so the line still
 * reads after a rename or removal; empty when the location stays.
 */
export function locationChanges(before: Location | null, after: Location | null): FieldChange[] {
  if (before?.id === after?.id) {
    return [];
  }
  return [
    {
      field: "location",
      oldValue: before?.id ?? null,
      newValue: after?.id ?? null,
      oldLabel: before?.name ?? null,
      newLabel: after?.name ?? null,
    },
  ];
}
