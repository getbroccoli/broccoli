import type { Orm, Tx } from "@getbroccoli/sdk/db";
import type { CalendarDate } from "@getbroccoli/sdk/dates";
import type { Employee } from "@getbroccoli/sdk/employees";

import { employmentRepository } from "./employmentRepository";
import { termsRepository } from "./termsRepository";

/**
 * Opens an open-ended employment for each inserted employee, starting on the start date of the
 * row that inserted them, puts them on their location's default terms, and returns the employees.
 */
export async function openEmployments(
  db: Orm | Tx,
  inserted: Employee[],
  rows: readonly { email: string | null; startDate: CalendarDate | null }[],
): Promise<Employee[]> {
  // Only a row inserted alone may have no email, so an email still names one row.
  const startDates = new Map<string | null, CalendarDate | null>();
  for (const { email, startDate } of rows) {
    // The first row with an email is the one inserted; a later one was skipped.
    if (!startDates.has(email)) {
      startDates.set(email, startDate);
    }
  }
  await employmentRepository(db).insertOpen(
    inserted.map(({ id, email }) => ({ employeeId: id, startDate: startDates.get(email) ?? null })),
  );
  await termsRepository(db).joinDefaultTerms(inserted);
  return inserted;
}
