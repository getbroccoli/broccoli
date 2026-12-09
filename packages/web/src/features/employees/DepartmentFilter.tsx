import { cn } from "@broccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type DepartmentColour } from "./departmentColour";

type Props = {
  /** Every department, in the order the query returned them; empty until they load or when they fail. */
  departments: readonly { id: string; name: string }[];
  /** Whether the departments still load, so a saved value is not yet known to be unavailable. */
  departmentsLoading: boolean;
  /** Each department's colour, so the picked one colours the control as its chip does. */
  colourById: ReadonlyMap<string, DepartmentColour>;
  /** The department the list narrows to; undefined for all of them. */
  value: string | undefined;
  onChange: (department: string | undefined) => void;
};

/** The People toolbar's department filter: one department, or all of them. */
export function DepartmentFilter({
  departments,
  departmentsLoading,
  colourById,
  value,
  onChange,
}: Props) {
  const colour = value ? colourById.get(value) : undefined;
  // The control keeps the active department while the loaded names don't hold it, so picking "All
  // departments" can still clear a saved filter; while names load it says so, not "unavailable".
  const missingDepartmentOption =
    value !== undefined && !departments.some(({ id }) => id === value) ? (
      <option value={value}>
        {departmentsLoading
          ? t("people.filter.department.loading")
          : t("people.filter.department.unavailable")}
      </option>
    ) : undefined;
  return (
    <select
      aria-label={t("people.filter.department.label")}
      className={cn(
        "h-7 w-40 min-w-0 shrink rounded-lg border border-input bg-background px-2 text-[12.5px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        colour && [colour.chip, "border-transparent"],
      )}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value || undefined)}
    >
      <option value="">{t("people.filter.department.all")}</option>
      {departments.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
      {missingDepartmentOption}
    </select>
  );
}
