import { CaretDown } from "@phosphor-icons/react";
import type { ComponentProps, ReactNode } from "react";
import { Button, cn } from "@getbroccoli/web-sdk/ui";

type Props = ComponentProps<typeof Button> & {
  label: string;
  /** The value as the field shows it. */
  shown: ReactNode;
  /** The value as a screen reader reads it, when `shown` is not text. */
  shownLabel?: string;
  /** Shows the value muted, as an empty one. */
  empty?: boolean;
};

/** The button a field's picker opens from, naming the field and showing its value. */
export function PickerButton({
  label,
  shown,
  shownLabel,
  empty = false,
  className,
  ...props
}: Props) {
  const valueLabel =
    shownLabel ?? (typeof shown === "string" || typeof shown === "number" ? String(shown) : "");
  return (
    <Button
      type="button"
      variant="outline"
      aria-label={valueLabel ? `${label}: ${valueLabel}` : label}
      className={cn(
        "w-full justify-between font-normal",
        empty && "text-muted-foreground",
        className,
      )}
      {...props}
    >
      <span className="truncate">{shown}</span>
      <CaretDown aria-hidden data-caret className="text-muted-foreground" />
    </Button>
  );
}
