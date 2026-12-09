import { invalidInput, parseUuid } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type { FieldChange } from "@getbroccoli/sdk/records";

import { departmentRepository, locationRepository } from "../db";
import { type Department, departmentChanges, type Location, locationChanges } from "../domain";

/** The location an update moves the person to, held until commit; refuses an id that names none. */
export async function holdLocation(tx: Tx, locationId: string | null): Promise<Location | null> {
  if (locationId === null) {
    return null;
  }
  const id = parseUuid(locationId);
  const location = id ? await locationRepository(tx).findAndHold(id) : null;
  if (!location) {
    throw invalidInput([{ field: "locationId", code: "not_found" }]);
  }
  return location;
}

/** The history change of moving from the location `beforeId` to `after`. */
export async function movedLocation(
  tx: Tx,
  beforeId: string | null,
  after: Location | null,
): Promise<FieldChange[]> {
  const [before] = beforeId ? await locationRepository(tx).findByIds([beforeId]) : [];
  return locationChanges(before ?? null, after);
}

/** The department an update moves the person to, held until commit; refuses an id that names none. */
export async function holdDepartment(
  tx: Tx,
  departmentId: string | null,
): Promise<Department | null> {
  if (departmentId === null) {
    return null;
  }
  const id = parseUuid(departmentId);
  const department = id ? await departmentRepository(tx).findAndHold(id) : null;
  if (!department) {
    throw invalidInput([{ field: "departmentId", code: "not_found" }]);
  }
  return department;
}

/** The history change of moving from the department `beforeId` to `after`. */
export async function movedDepartment(
  tx: Tx,
  beforeId: string | null,
  after: Department | null,
): Promise<FieldChange[]> {
  const [before] = beforeId ? await departmentRepository(tx).findByIds([beforeId]) : [];
  return departmentChanges(before ?? null, after);
}
