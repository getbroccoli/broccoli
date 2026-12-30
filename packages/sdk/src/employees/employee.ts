import type { CalendarDate } from "../dates";

/** Someone who works for the company. Later also agents and robots. */
export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  /** Work email, lowercased and unique, or null; everyone who signs in has one. */
  email: string | null;
  jobTitle: string | null;
  /** Where they work now, or null. */
  locationId: string | null;
  /** The department they are in now, or null. */
  departmentId: string | null;
  /** The file holding their avatar, or null. */
  avatarFileId: string | null;
  createdAt: Date;
  /** The user who signs in as this employee, or null. */
  userId: string | null;
}

/** One employment of an employee; a null start is unknown, a null end open-ended. */
export interface EmploymentPeriod {
  startDate: CalendarDate | null;
  endDate: CalendarDate | null;
}

/** Employees by first then last name, ignoring case, as people are listed to read. */
export function sortByName(employees: Iterable<Employee>): Employee[] {
  return [...employees].toSorted(
    (a, b) =>
      a.firstName.toLowerCase().localeCompare(b.firstName.toLowerCase()) ||
      a.lastName.toLowerCase().localeCompare(b.lastName.toLowerCase()) ||
      a.id.localeCompare(b.id),
  );
}
