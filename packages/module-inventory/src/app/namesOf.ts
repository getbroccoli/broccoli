import type { Employee, Employees, Location } from "@getbroccoli/sdk/employees";
import type { SecurityContext } from "@getbroccoli/sdk/security";

/** The names of these people and places the caller may read, by id, for history lines. */
export async function namesOf(
  employees: Employees,
  ctx: SecurityContext,
  people: string[],
  places: (string | null)[],
): Promise<Map<string, string>> {
  const [persons, locations] = await Promise.all([
    employees.read(ctx, people),
    employees.readLocations(
      ctx,
      places.filter((id) => id !== null),
    ),
  ]);
  return namesById(persons, locations);
}

/** The names of people and places already read, by id. */
export function namesById(
  persons: ReadonlyMap<string, Employee>,
  locations: ReadonlyMap<string, Location>,
): Map<string, string> {
  return new Map([
    ...[...persons.values()].map(
      ({ id, firstName, lastName }) => [id, `${firstName} ${lastName}`] as const,
    ),
    ...[...locations.values()].map(({ id, name }) => [id, name] as const),
  ]);
}
