import type { ComponentProps, ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { PickerButton } from "./PickerButton";

type Props = Omit<ComponentProps<typeof PickerButton>, "value"> &
  Pick<ComponentProps<typeof DropdownMenu>, "defaultOpen" | "onOpenChange"> & {
    /** The picked option's value; "" is none. */
    value: string;
    options: readonly { value: string; label: ReactNode }[];
    /** The menu item that empties the field; without it a value must stay picked. */
    clearLabel?: string;
    onPick: (value: string) => void;
  };

/** A field's button that opens its options, with one below them that empties it. */
export function OptionPicker({
  value,
  options,
  clearLabel,
  onPick,
  defaultOpen,
  onOpenChange,
  ...button
}: Props) {
  return (
    <DropdownMenu defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger render={<PickerButton empty={!value} {...button} />} />
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={value} onValueChange={(next: string) => onPick(next)}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
          {clearLabel && options.length > 0 && <DropdownMenuSeparator />}
          {clearLabel && (
            <DropdownMenuRadioItem value="" closeOnClick>
              {clearLabel}
            </DropdownMenuRadioItem>
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
