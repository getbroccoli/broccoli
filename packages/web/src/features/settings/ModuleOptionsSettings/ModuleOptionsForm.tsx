import { useState } from "react";
import { toast } from "sonner";
import { usePayloadMutation } from "@getbroccoli/web-sdk/data";
import { Button, FieldError, Input, Label } from "@getbroccoli/web-sdk/ui";

import {
  type ModuleOptionsSettingsQuery,
  RecordHistoryDocument,
  UpdateModuleOptionsDocument,
} from "@/__generated__/graphql";
import { t } from "@/i18n";

import { failureOf } from "./failureOf";

type ModuleOptions = ModuleOptionsSettingsQuery["moduleOptions"][number];
type Option = ModuleOptions["options"][number];

type Props = {
  moduleOptions: ModuleOptions;
};

/** One field per option in the module's order; saving sends only the options that changed. */
export function ModuleOptionsForm({ moduleOptions: { id, options } }: Props) {
  // Only the fields typed in, so the others always show the saved values.
  const [edits, setEdits] = useState<Record<string, string>>({});
  // Own keys only: an option may be keyed like an inherited property, such as `toString`.
  const shown = (option: Option) =>
    Object.hasOwn(edits, option.key) ? edits[option.key]! : savedText(option);
  const [save, { loading: saving, error, payloadError }] = usePayloadMutation(
    UpdateModuleOptionsDocument,
    // The module's history is open below the form, and the save's line is on the server.
    { refetch: [RecordHistoryDocument] },
  );
  const changed = options.filter((option) => shown(option) !== savedText(option));
  const failure = failureOf(payloadError ?? null, !!error, options);

  const submit = async () => {
    const valuesJson = Object.fromEntries(
      changed.map((option) => [option.key, typed(option, shown(option))]),
    );
    try {
      await save({ variables: { input: { moduleId: id, valuesJson } } });
      setEdits({});
      toast.success(t("settings.moduleOptions.saved"));
    } catch {
      // `usePayloadMutation` keeps the failure for display.
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <fieldset className="flex max-w-md flex-col gap-4" disabled={saving}>
        {options.map((option) => {
          const fieldId = `module-option-${option.key}`;
          const message = Object.hasOwn(failure.fields, option.key)
            ? failure.fields[option.key]
            : undefined;
          return (
            <div key={option.key} className="flex flex-col gap-2">
              <Label htmlFor={fieldId}>{option.label}</Label>
              <Input
                id={fieldId}
                inputMode={option.__typename === "IntegerModuleOption" ? "numeric" : undefined}
                autoComplete="off"
                className="h-10 rounded-lg"
                value={shown(option)}
                onChange={(event) => setEdits(editedTo(edits, option, event.target.value))}
                aria-invalid={message !== undefined}
                aria-describedby={message ? `${fieldId}-error` : `${fieldId}-hint`}
              />
              <FieldError id={`${fieldId}-error`} message={message} />
              {!message && option.description && (
                <p id={`${fieldId}-hint`} className="text-sm break-words text-muted-foreground">
                  {option.description}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
      {failure.form && (
        <p role="alert" className="text-sm break-words text-destructive">
          {failure.form}
        </p>
      )}
      <div>
        <Button type="submit" disabled={saving || changed.length === 0}>
          {t(saving ? "settings.moduleOptions.saving" : "settings.moduleOptions.save")}
        </Button>
      </div>
    </form>
  );
}

/** The edits with the option's field at `text`; back at its saved value, the field follows the saved one again. */
function editedTo(edits: Record<string, string>, option: Option, text: string) {
  const others = Object.fromEntries(Object.entries(edits).filter(([key]) => key !== option.key));
  return text === savedText(option) ? others : { ...others, [option.key]: text };
}

/** The option's saved value as its field shows it. */
function savedText(option: Option): string {
  return String(option.__typename === "TextModuleOption" ? option.textValue : option.integerValue);
}

/** A whole number field's text as a number when it reads as one; the server refuses the rest. */
function typed(option: Option, text: string): string | number {
  if (option.__typename !== "IntegerModuleOption") return text;
  const number = Number(text);
  return text.trim() !== "" && Number.isFinite(number) ? number : text;
}
