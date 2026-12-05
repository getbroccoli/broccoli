import { type ComponentRenderProps, useBoundProp } from "@json-render/react";
import { useLayoutEffect, useState } from "react";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@broccoli/web-sdk/ui";

import { EmployeeSearch, type PersonOption, personName } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "./FieldValue";
import { idOf } from "./idOf";
import { RecordFormInputsPart } from "./RecordFormInputsPart";
import { RecordUnavailable } from "./RecordUnavailable";
import { usePageRecord } from "./usePageRecord";

/** Each person field's picked id, null for none, as the form writes them into its state. */
type FormValues = Record<string, string | null>;

type Props = { recordType: string; recordId?: unknown; fields: string[]; state?: FormValues };

/** A record form: of a record's person fields, or of inputs only, which read no record. */
export function RecordFormPart(props: ComponentRenderProps<Props | InputsProps>) {
  return "inputs" in props.element.props ? (
    <RecordFormInputsPart {...(props as ComponentRenderProps<InputsProps>)} />
  ) : (
    <RecordBackedForm {...(props as ComponentRenderProps<Props>)} />
  );
}

type InputsProps = Parameters<typeof RecordFormInputsPart>[0]["element"]["props"];

/**
 * Inputs for a record's person fields, showing its values: the first pick writes every field to
 * `<state>`, the record's values with the pick, and saves nothing, as a step's action does. Until
 * then `<state>` stays empty, so a page shows Save only after a deliberate pick for this record.
 */
function RecordBackedForm({ element, bindings }: ComponentRenderProps<Props>) {
  const { recordType, recordId, fields, state } = element.props;
  const [form, setForm] = useBoundProp<FormValues | undefined>(state, bindings?.state);
  const id = idOf(recordId);
  // Blank only for a form the page declares without a record, never one whose binding is unset.
  const blankWithoutId = !Object.hasOwn(element.props, "recordId");
  const record = usePageRecord(recordType, id, fields, { blankWithoutId });
  // Names of the people picked here, which the record's own labels do not hold.
  const [picked, setPicked] = useState<ReadonlyMap<string, PersonOption>>(new Map());
  useLayoutEffect(() => {
    // Picks belong to the record they were made for: another record starts with none, before it paints.
    return () => setForm(undefined);
  }, [id, setForm]);
  if (record.status !== "ready") return <RecordUnavailable record={record} />;
  const values: FormValues =
    form ?? Object.fromEntries(fields.map((name) => [name, idOf(record.values[name])]));
  const nameOf = (id: string) => {
    const person = picked.get(id) ?? record.labels.people.get(id);
    if (person) return personName({ ...person, avatarUrl: null, detail: null });
    return t(
      record.labels.peopleLoading ? "processes.form.nameLoading" : "processes.form.nameUnknown",
    );
  };
  return (
    <div className="grid gap-4">
      {record.fields
        .filter((field) => field.kind === "PERSON")
        .map((field) => (
          <PersonInput
            key={field.name}
            field={field}
            value={values[field.name] ?? null}
            shown={nameOf}
            onPick={(person) => {
              if (person) setPicked((names) => new Map(names).set(person.id, person));
              setForm({ ...values, [field.name]: person?.id ?? null });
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
