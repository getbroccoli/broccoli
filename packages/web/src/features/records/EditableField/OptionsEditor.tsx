import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { FieldEditorProps } from "../recordDescription";
import { PickerButton } from "./PickerButton";

type Props = FieldEditorProps & {
  /** What an empty field reads as; "None" by default. */
  noneLabel?: string;
  /** The menu item that empties the field; apart from noneLabel so an option named "None" stays distinct. */
  clearLabel?: string;
};

/** An editor that picks one of the field's options, or none; a held value it no longer offers still shows. */
export function OptionsEditor({
  field,
  value,
  invalid,
  describedBy,
  onChange,
  onDone,
  onRevert,
  noneLabel = t("records.field.none"),
  clearLabel = t("records.field.clear"),
}: Props) {
  const shown = value ? field.format(value) : noneLabel;
  return (
    <DropdownMenu
      // Opened by a click on the field; a field shown for its refusal stays shut so the reason shows.
      defaultOpen={!invalid}
      onOpenChange={(open, { reason }) => {
        if (open) return;
        if (reason === "escape-key") onRevert();
        else onDone();
      }}
    >
      <DropdownMenuTrigger
        render={
          <PickerButton
            label={field.label}
            shown={shown}
            aria-invalid={invalid}
            aria-describedby={describedBy}
          />
        }
      />
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup value={value} onValueChange={(next: string) => onChange(next)}>
          {field.options?.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
          {field.options?.length ? <DropdownMenuSeparator /> : null}
          <DropdownMenuRadioItem value="" closeOnClick>
            {clearLabel}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
