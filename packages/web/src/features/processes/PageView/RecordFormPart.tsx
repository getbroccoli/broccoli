import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { useId, useLayoutEffect, useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@broccoli/web-sdk/ui";
import { MarkdownField } from "@broccoli/web-sdk/markdown";
import { MAX_MARKDOWN_LENGTH } from "@broccoli/web-sdk/pages";

import { EmployeeSearch, type PersonOption, personName } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "./FieldValue";
import { idOf } from "./idOf";
import { RecordUnavailable } from "./RecordUnavailable";
import { usePageRecord } from "./usePageRecord";

/** Each person field's picked id, null for none, as the form writes them into its state. */
type FormValues = Record<string, string | null>;

type Props = { recordType: string; recordId?: unknown; fields: string[]; state?: FormValues };

/**
 * Inputs for a record's person and Markdown fields, showing its values: the first change writes
 * every field to `<state>`, the record's values with the change, and saves nothing, as a step's
 * action does. Until then `<state>` stays empty, so a page shows Save only after a deliberate change.
 */
export function RecordFormPart({ element, bindings }: ComponentRenderProps<Props>) {
  const { recordType, recordId, fields, state } = element.props;
  const [form, setForm] = useBoundProp<FormValues | undefined>(state, bindings?.state);
  const id = idOf(recordId);
  // Blank only for a form the page declares without a record, never one whose binding is unset.
  const blankWithoutId = !Object.hasOwn(element.props, "recordId");
  const record = usePageRecord(recordType, id, fields, { blankWithoutId });
  // Names of the people picked here, which the record's own labels do not hold.
  const [picked, setPicked] = useState<ReadonlyMap<string, PersonOption>>(new Map());
  // Per form, so two forms on a page with a field of the same name keep their labels apart.
  const formId = useId();
  useLayoutEffect(() => {
    // Picks belong to the record they were made for: another record starts with none, before it paints.
    return () => setForm(undefined);
  }, [id, setForm]);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const values: FormValues =
    form ??
    Object.fromEntries(
      fields.map((name) => {
        const field = record.fields.find((each) => each.name === name);
        return [
          name,
          field?.kind === "MARKDOWN" ? textOf(record.values[name]) : idOf(record.values[name]),
        ];
      }),
    );
  const nameOf = (id: string) => {
    const person = picked.get(id) ?? record.labels.people.get(id);
    if (person) return personName(person);
    return t(
      record.labels.peopleLoading ? "processes.form.nameLoading" : "processes.form.nameUnknown",
    );
  };
  return (
    <div className="grid gap-4">
      {record.fields.map((field) =>
        field.kind === "PERSON" ? (
          <PersonInput
            key={field.name}
            id={`${formId}-${field.name}`}
            field={field}
            value={values[field.name] ?? null}
            shown={nameOf}
            onPick={(person) => {
              if (person) setPicked((names) => new Map(names).set(person.id, person));
              setForm({ ...values, [field.name]: person?.id ?? null });
            }}
          />
        ) : field.kind === "MARKDOWN" ? (
          <MarkdownField
            key={`${id}-${field.name}`}
            id={`${formId}-${field.name}`}
            label={field.label}
            defaultValue={textOf(record.values[field.name])}
            maxLength={MAX_MARKDOWN_LENGTH}
            onChange={(text) => setForm({ ...values, [field.name]: text })}
          />
        ) : null,
      )}
    </div>
  );
}

/** A Markdown field's text, or empty when the record holds none. */
function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function PersonInput({
  id,
  field,
  value,
  shown,
  onPick,
}: {
  id: string;
  field: ListField;
  value: string | null;
  shown: (id: string) => string;
  onPick: (person: PersonOption | null) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {field.label}
      </label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button id={id} type="button" variant="outline" size="lg" className="justify-start">
              {value ? shown(value) : t("processes.form.none")}
            </Button>
          }
        />
        <PopoverContent align="start" className="w-72 p-0">
          <EmployeeSearch
            label={field.label}
            selectedId={value ?? ""}
            onPick={(person) => {
              onPick(person);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}
