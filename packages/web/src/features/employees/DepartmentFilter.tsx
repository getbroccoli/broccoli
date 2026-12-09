import { cn } from "@getbroccoli/web-sdk/ui";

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
  /** Extra classes, so a toolbar can size the control beside its other pickers. */
  className?: string;
};

/** The People toolbar's department filter: one department, or all of them. */
export function DepartmentFilter({
  departments,
  departmentsLoading,
  colourById,
  value,
  onChange,
  className,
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
    <label
      className={cn(
        "flex h-7 min-w-0 items-center gap-1.5 rounded-sm border border-input bg-background px-2 text-[12.5px] focus-within:ring-2 focus-within:ring-ring focus-within:outline-none",
        colour && [colour.chip, "border-transparent"],
        className,
      )}
    >
      <span className="shrink-0 text-muted-foreground sm:hidden">
        {t("people.filter.department.short")}
      </span>
      <span className="hidden shrink-0 text-muted-foreground sm:inline">
        {t("people.filter.department.title")}
      </span>
      <select
        aria-label={t("people.filter.department.label")}
        className="min-w-0 flex-1 truncate bg-transparent font-semibold focus-visible:outline-none"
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
    </label>
  );
}
