import { DatePicker, Input } from "@getbroccoli/web-sdk/ui";

import { t } from "@/i18n";

import type { FieldEditorProps } from "../recordDescription";
import { OptionsEditor } from "./OptionsEditor";

type Props = FieldEditorProps;

/**
 * The editor a record field uses: a text input, a date picker that closes on a pick, a menu of
 * options, or its own.
 */
export function FieldEditor(props: Props) {
  const { field, value, invalid, describedBy, onChange, onDone, onRevert } = props;
  if (typeof field.editor === "function") {
    const OwnEditor = field.editor;
    return <OwnEditor {...props} />;
  }
  if (field.editor === "options") return <OptionsEditor {...props} />;
  if (field.editor === "date") {
    return (
      <div
        onKeyDown={(event) => {
          // Only on the picker's button; the calendar, in a portal, closes itself on Escape.
          if (event.key !== "Escape" || !event.currentTarget.contains(event.target as Node)) return;
          event.stopPropagation();
          onRevert();
        }}
      >
        <DatePicker
          value={value}
          onChange={(next) => {
            onChange(next);
            onDone();
          }}
          placeholder={t("records.field.empty")}
          clearLabel={field.clearLabel}
          autoFocus
          aria-label={field.label}
          aria-invalid={invalid}
          aria-describedby={describedBy}
        />
      </div>
    );
  }
  return (
    <Input
      value={value}
      autoFocus
      aria-label={field.label}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onDone}
      onKeyDown={(event) => {
        if (event.key === "Enter") onDone();
        if (event.key === "Escape") {
          // Escape reverts this field only; it must not also close the panel.
          event.stopPropagation();
          onRevert();
        }
      }}
    />
  );
}
