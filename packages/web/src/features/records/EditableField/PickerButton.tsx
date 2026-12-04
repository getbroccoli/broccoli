import { CaretDown } from "@phosphor-icons/react";
import type { ComponentProps } from "react";
import { Button, cn } from "@broccoli/web-sdk/ui";

type Props = ComponentProps<typeof Button> & {
  label: string;
  /** The value as the field shows it. */
  shown: string;
  /** Shows the value muted, as an empty one. */
  empty?: boolean;
};

/** The button a field's picker opens from, naming the field and showing its value. */
export function PickerButton({ label, shown, empty = false, className, ...props }: Props) {
  return (
    <Button
      type="button"
      variant="outline"
      aria-label={`${label}: ${shown}`}
      className={cn(
        "w-full justify-between font-normal",
        empty && "text-muted-foreground",
        className,
      )}
      {...props}
    >
      <span className="truncate">{shown}</span>
      <CaretDown aria-hidden className="text-muted-foreground" />
    </Button>
  );
}
