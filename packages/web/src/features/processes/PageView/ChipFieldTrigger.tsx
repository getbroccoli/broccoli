import { PencilSimple } from "@phosphor-icons/react";
import { cn } from "@getbroccoli/web-sdk/ui";
import type { ComponentProps, ReactNode } from "react";

type Props = ComponentProps<"button"> & {
  /** What pressing it does, such as "Edit labels", which a screen reader announces for the values. */
  label: string;
  /** The field's value refused, which marks the control invalid. */
  invalid?: boolean;
  describedBy?: string;
  children: ReactNode;
};

/** A field's value as one button: its chips, or a muted prompt, with a pencil once the pointer or keyboard is on it. */
export function ChipFieldTrigger({
  label,
  invalid,
  describedBy,
  children,
  className,
  ...props
}: Props) {
  return (
    <button
      {...props}
      type="button"
      aria-label={label}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      className={cn(
        // Its padding keeps the hover background off the value, and the negative margin lines the
        // value up with the rows around it, whose controls carry the same padding.
        "group/field -ml-1.5 flex w-full min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        className,
      )}
    >
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{children}</span>
      <PencilSimple
        aria-hidden
        className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover/field:opacity-100 group-focus-visible/field:opacity-100"
      />
    </button>
  );
}
