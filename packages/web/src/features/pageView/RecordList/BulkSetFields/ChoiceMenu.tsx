import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import { type ListField, offeredOptions } from "../../listField";
import type { FormValue } from "../../RecordFormField";
import { ToneLabel } from "../../ToneLabel";

type Props = {
  field: ListField;
  disabled: boolean;
  onSet: (value: FormValue) => void;
};

/** A choice field's options with their colour dots, and "None" when the field may be emptied. */
export function ChoiceMenu({ field, disabled, onSet }: Props) {
  const offered = offeredOptions(field);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={<Button type="button" variant="outline" size="sm" />}
      >
        {t("processes.list.bulkSet.set", { field: field.label })}
      </DropdownMenuTrigger>
      {/* Wider than its trigger, so a long option reads whole. */}
      <DropdownMenuContent align="start" className="w-auto min-w-44">
        {offered.map((option) => (
          <DropdownMenuItem key={option.id} onClick={() => onSet(option.id)}>
            <ToneLabel label={option.label} tone={option.tone} />
          </DropdownMenuItem>
        ))}
        {!field.required && (
          <>
            {offered.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onClick={() => onSet(null)}>
              {t("processes.form.none")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
