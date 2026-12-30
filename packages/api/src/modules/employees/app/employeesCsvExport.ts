import type { RecordExportRegistration } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { CustomFieldReading, CustomFields } from "../../../core/customFields";
import { uniqueHeaders } from "../domain";
import type { DepartmentService } from "./departmentService";
import type { EmployeeManagerService } from "./employeeManagerService";
import type { EmployeeReadService } from "./employeeReadService";
import type { LocationService } from "./locationService";

type ExportedServices = Pick<EmployeeReadService, "readEmployees" | "readStartDates"> &
  Pick<EmployeeManagerService, "readManagers"> &
  Pick<DepartmentService, "listDepartments"> &
  Pick<LocationService, "listLocations">;

const BUILT_IN_HEADERS = [
  "First name",
  "Last name",
  "Work email",
  "Job title",
  "Manager",
  "Department",
  "Location",
  "Start date",
];

/**
 * The people list's own CSV: each person's built-in fields, then every custom field the caller may
 * read on any of them.
 */
export function employeesCsvExport(
  services: ExportedServices,
  customFields: CustomFields,
): RecordExportRegistration {
  return {
    label: "People",
    recordType: "employee",
    summary: "one row per person",
    plain: true,
    write: async (ctx, employeeIds) => {
      const [builtIn, custom] = await Promise.all([
        builtInCells(services, ctx, employeeIds),
        customCells(services, customFields, ctx, employeeIds),
      ]);
      const headers = uniqueHeaders([...BUILT_IN_HEADERS, ...custom.labels]);
      const rows = [...builtIn].map(([id, cells]) => {
        const all = [...cells, ...custom.cellsOf(id)];
        return Object.fromEntries(headers.map((header, at) => [header, all[at]!]));
      });
      return { rows };
    },
  };
}

/** Each person's cells under `BUILT_IN_HEADERS`, in the order asked for. */
async function builtInCells(
  services: ExportedServices,
  ctx: SecurityContext,
  employeeIds: readonly string[],
): Promise<Map<string, string[]>> {
  const [employees, managers, startDates, departments, locations] = await Promise.all([
    services.readEmployees(ctx, employeeIds),
    services.readManagers(ctx, employeeIds),
    services.readStartDates(ctx, employeeIds),
    services.listDepartments(ctx),
    services.listLocations(ctx),
  ]);
  const departmentNames = new Map(departments.map(({ id, name }) => [id, name]));
  const locationNames = new Map(locations.map(({ id, name }) => [id, name]));
  return new Map(
    employeeIds.flatMap((id) => {
      const employee = employees.get(id);
      if (!employee) return [];
      const manager = managers.get(id);
      const cells = [
        employee.firstName,
        employee.lastName,
        employee.email ?? "",
        employee.jobTitle ?? "",
        manager ? `${manager.firstName} ${manager.lastName}` : "",
        departmentNames.get(employee.departmentId ?? "") ?? "",
        locationNames.get(employee.locationId ?? "") ?? "",
        startDates.get(id) ?? "",
      ];
      return [[id, cells] as const];
    }),
  );
}

/** The labels of the custom fields the caller may read on anyone here, and each person's cells. */
async function customCells(
  services: ExportedServices,
  customFields: CustomFields,
  ctx: SecurityContext,
  employeeIds: readonly string[],
) {
  const readings = await customFields.readValues(ctx, "employee", employeeIds);
  const all = [...readings.values()].flat();
  const readable = new Set(all.map(({ field }) => field.id));
  const fields = customFields.activeFields("employee").filter(({ id }) => readable.has(id));
  const people = await services.readEmployees(
    ctx,
    all.flatMap(({ field, value }) => (field.type === "person" && value ? [String(value)] : [])),
  );
  const names = new Map(
    [...people].map(([id, { firstName, lastName }]) => [id, `${firstName} ${lastName}`]),
  );
  return {
    labels: fields.map(({ label }) => label),
    cellsOf: (id: string) => {
      const own = new Map(readings.get(id)?.map((reading) => [reading.field.id, reading]));
      return fields.map((field) => textOf(own.get(field.id), names));
    },
  };
}

/** A custom value as people see it; blank without one, or where this person's is not readable. */
function textOf(reading: CustomFieldReading | undefined, names: ReadonlyMap<string, string>) {
  if (reading === undefined || reading.value === null) return "";
  const { field, value } = reading;
  switch (field.type) {
    case "choice":
      return field.options.find(({ id }) => id === value)?.label ?? "";
    case "person":
      return names.get(String(value)) ?? "";
    case "boolean":
      return value ? "Yes" : "No";
    default:
      return String(value);
  }
}
