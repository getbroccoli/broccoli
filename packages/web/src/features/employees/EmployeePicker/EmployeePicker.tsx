import { Popover, PopoverContent, PopoverTrigger } from "@getbroccoli/web-sdk/ui";

import { type FieldEditorProps, PickerButton } from "@/features/records";
import { t } from "@/i18n";

import { EmployeeSearch } from "./EmployeeSearch";

type Props = FieldEditorProps & {
  /** Leaves the record's own person out, as a manager; true by default. */
  excludesRecord?: boolean;
};

/**
 * An editor for a field that holds a person, such as the manager: a popover that searches people
 * by name or email and picks one, or none; the record's own person is left out unless allowed. The value is the
 * picked person's id; "" is none.
 */
export function EmployeePicker({
  field,
  recordId,
  value,
  invalid,
  describedBy,
  onChange,
  onDone,
  onRevert,
  excludesRecord = true,
}: Props) {
  const shown = value ? field.format(value) : t("people.panel.employeePicker.none");
  return (
    <Popover
      // Opened by a click on the field; a field shown for its refusal stays shut so the reason shows.
      defaultOpen={!invalid}
      onOpenChange={(open, { reason }) => {
        if (open) return;
        if (reason === "escape-key") onRevert();
        else onDone();
      }}
    >
      <PopoverTrigger
        render={
          <PickerButton
            label={field.label}
            shown={shown}
            empty={!value}
            aria-invalid={invalid}
            aria-describedby={describedBy}
          />
        }
      />
      <PopoverContent align="start" className="w-72 p-0">
        <EmployeeSearch
          label={field.label}
          excludedIds={excludesRecord ? [recordId] : undefined}
          selectedId={value}
          onPick={(person) => {
            onChange(person?.id ?? "");
            onDone();
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

/** An editor for a field that may hold anyone, the record's own person too. */
export function AnyEmployeePicker(props: FieldEditorProps) {
  return <EmployeePicker {...props} excludesRecord={false} />;
}
