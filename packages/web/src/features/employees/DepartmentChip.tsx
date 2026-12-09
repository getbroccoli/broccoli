import { cn } from "@getbroccoli/web-sdk/ui";

import { type DepartmentColour, type NamedDepartment } from "./departmentColour";

/** A chip whose department is not in the loaded list yet, such as while departments load. */
const UNCOLOURED_DEPARTMENT = "bg-muted text-muted-foreground";

type Props = {
  /** The department the chip names. */
  department: NamedDepartment;
  /** The department's palette entry, or undefined when the colour map lacks it. */
  colour: DepartmentColour | undefined;
  /** Extra classes, for a place that needs a shorter chip than the People column's. */
  className?: string;
};

/** One department's name as a chip, in the colour its filter and the People column share. */
export function DepartmentChip({ department, colour, className }: Props) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center truncate rounded px-2 py-0.5 text-[11px] font-medium",
        colour?.chip ?? UNCOLOURED_DEPARTMENT,
        className,
      )}
    >
      {department.name}
    </span>
  );
}
