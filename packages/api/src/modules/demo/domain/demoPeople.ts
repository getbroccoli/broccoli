import { type CalendarDate, addDays } from "@getbroccoli/sdk/dates";

import type { NewEmployeeInput } from "../../employees";
import { DEMO_PEOPLE } from "./demoCompany";

/** A demo employee, the key that names their avatar, their manager's email and their location. */
export interface DemoPerson {
  key: string;
  employee: NewEmployeeInput;
  managerEmail: string | null;
  locationName: string;
  isOwner: boolean;
  /** The person who holds Admin in a sandbox, where demo people have accounts. */
  isAdmin: boolean;
  /** The person who holds the demo People Partner profile in a sandbox, where demo people have accounts. */
  isPeoplePartner: boolean;
}

/** The demo company's people, with start dates counted from `today`. */
export function demoPeople(today: CalendarDate): DemoPerson[] {
  return DEMO_PEOPLE.map(
    (
      {
        firstName,
        lastName,
        jobTitle = null,
        manager,
        startedDaysAgo,
        isOwner = false,
        isAdmin = false,
        isPeoplePartner = false,
      },
      index,
    ) => ({
      key: `${firstName}-${lastName}`.toLowerCase(),
      employee: {
        firstName,
        lastName,
        email: emailOf(`${firstName} ${lastName}`),
        jobTitle,
        startDate: startedDaysAgo === undefined ? null : addDays(today, -startedDaysAgo),
      },
      managerEmail: manager === undefined ? null : emailOf(manager),
      locationName: DEMO_LOCATIONS[index % DEMO_LOCATIONS.length]!,
      isOwner,
      isAdmin,
      isPeoplePartner,
    }),
  );
}

/** The demo company's offices, handed out in turn so each has people. */
const DEMO_LOCATIONS = ["London", "Manchester", "Remote"];

/** The demo address of a demo person, by their full name. */
export function emailOf(fullName: string): string {
  return `${fullName.replace(" ", ".")}@example.com`.toLowerCase();
}
