import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { useEffect, useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@broccoli/web-sdk/ui";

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
 * Inputs for a record's person fields, starting from its values: each pick writes `<state>/<field>`
 * and saves nothing, as a step's action does.
 */
export function RecordFormPart({ element, bindings }: ComponentRenderProps<Props>) {
  const { recordType, recordId, fields, state } = element.props;
  const [form, setForm] = useBoundProp<FormValues | undefined>(state, bindings?.state);
  const record = usePageRecord(recordType, idOf(recordId), fields, { blankWithoutId: true });
  // Names of the people picked here, which the record's own labels do not hold.
  const [picked, setPicked] = useState<ReadonlyMap<string, PersonOption>>(new Map());
  const ready = record.status === "ready";
  useEffect(() => {
    // The form starts from the record's values once, so a step reading it gets them unchanged.
    if (ready && form === undefined) {
      setForm(Object.fromEntries(fields.map((name) => [name, idOf(record.values[name])])));
    }
  }, [ready, form, fields, record, setForm]);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const nameOf = (id: string) => {
    const person = picked.get(id) ?? record.labels.people.get(id);
    return person ? personName({ ...person, avatarUrl: null, detail: null }) : id;
  };
  return (
    <div className="grid gap-4">
      {record.fields
        .filter((field) => field.kind === "PERSON")
        .map((field) => (
          <PersonInput
            key={field.name}
            field={field}
            value={form?.[field.name] ?? null}
            shown={nameOf}
            onPick={(person) => {
              if (person) setPicked((names) => new Map(names).set(person.id, person));
              setForm({ ...form, [field.name]: person?.id ?? null });
            }}
          />
        ))}
    </div>
  );
}

function PersonInput({
  field,
  value,
  shown,
  onPick,
}: {
  field: ListField;
  value: string | null;
  shown: (id: string) => string;
  onPick: (person: PersonOption | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = `record-form-${field.name}`;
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
