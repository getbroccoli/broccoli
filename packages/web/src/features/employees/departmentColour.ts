/** A department as the People list reads it: the id and the name it shows. */
export type NamedDepartment = {
  id: string;
  name: string;
};

/**
 * The fixed colours a department's chip and filter use, in assignment order: eight distinct
 * palette entries whose dark text stays readable on its light background. Colour never stands
 * alone; the department's name always shows.
 */
export const DEPARTMENT_PALETTE = [
  "bg-emerald-100 text-emerald-900",
  "bg-sky-100 text-sky-900",
  "bg-amber-100 text-amber-900",
  "bg-violet-100 text-violet-900",
  "bg-rose-100 text-rose-900",
  "bg-teal-100 text-teal-900",
  "bg-indigo-100 text-indigo-900",
  "bg-orange-100 text-orange-900",
] as const;

/** One palette entry: the Tailwind classes a department's chip and filter carry. */
export type DepartmentColour = (typeof DEPARTMENT_PALETTE)[number];

/**
 * Each department's colour, assigned in case-insensitive name order, so a department keeps its
 * colour whatever order the query returned and colours wrap when there are more departments than
 * palette entries. Only the set of department names decides a colour; none is stored.
 */
export function departmentColours(
  departments: readonly NamedDepartment[],
): ReadonlyMap<string, DepartmentColour> {
  return new Map<string, DepartmentColour>(
    byName(departments).map(({ id }, index) => [id, colourAt(index)]),
  );
}

function colourAt(index: number): DepartmentColour {
  return DEPARTMENT_PALETTE[index % DEPARTMENT_PALETTE.length]!;
}

/** Departments sorted by name, ignoring case, with the id settling equal names. */
function byName(departments: readonly NamedDepartment[]): NamedDepartment[] {
  return [...departments].sort(
    (a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id),
  );
}
