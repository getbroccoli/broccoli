import type { RecordListFilter } from "@getbroccoli/web-sdk/pages";
import { Button, Checkbox, Input, Label } from "@getbroccoli/web-sdk/ui";
import { useState } from "react";

import { EmployeeSearch } from "@/features/employees";
import { t } from "@/i18n";

import type { ListField } from "./listField";
import { viewerFilterSchema } from "./viewerFilterOf";

type Props = { field: ListField; onAdd: (condition: RecordListFilter) => void };

/** The value control for one selected filter field. */
export function ListFilterValue({ field, onAdd }: Props) {
  const [values, setValues] = useState<string[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const name = field.name;
  if (field.kind === "PERSON" || field.kind === "PEOPLE") {
    return (
      <div className="grid gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onAdd({ field: name, isMe: true })}
        >
          {t("processes.list.me")}
        </Button>
        <EmployeeSearch
          label={field.label}
          selectedId=""
          onPick={(person) => person && onAdd({ field: name, equals: person.id })}
        />
      </div>
    );
  }
  if (field.kind === "BOOLEAN") {
    return (
      <div className="flex flex-wrap gap-2">
        {[true, false].map((equals) => (
          <Button
            key={String(equals)}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onAdd({ field: name, equals })}
          >
            {t(equals ? "processes.list.yes" : "processes.list.no")}
          </Button>
        ))}
      </div>
    );
  }

  const isRange = field.kind === "DATE" || field.kind === "NUMBER";
  const type = field.kind === "DATE" ? "date" : "number";
  const bound = (value: string) =>
    value === "" ? undefined : type === "number" ? Number(value) : value;
  const draft =
    field.kind === "CHOICE"
      ? { field: name, in: values }
      : isRange
        ? { field: name, from: bound(from), to: bound(to) }
        : { field: name, contains: from.trim() };
  const condition = viewerFilterSchema(field)?.safeParse(draft);

  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (condition?.success) onAdd(condition.data);
      }}
    >
      {field.kind === "CHOICE" ? (
        <fieldset className="grid max-h-56 gap-2 overflow-auto">
          <legend className="mb-2 text-sm text-muted-foreground">
            {t("processes.list.anyOf")}
          </legend>
          {field.options.map(({ id, label }) => (
            <Label key={id} className="flex items-center gap-2">
              <Checkbox
                checked={values.includes(id)}
                onCheckedChange={(checked) =>
                  setValues(checked ? [...values, id] : values.filter((value) => value !== id))
                }
              />
              {label}
            </Label>
          ))}
        </fieldset>
      ) : isRange ? (
        <div className="grid grid-cols-2 gap-2">
          <Label className="grid gap-1">
            {t("processes.list.from")}
            <Input
              type={type}
              step={type === "number" ? "any" : undefined}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Label>
          <Label className="grid gap-1">
            {t("processes.list.to")}
            <Input
              type={type}
              step={type === "number" ? "any" : undefined}
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </Label>
        </div>
      ) : (
        <Label className="grid gap-1">
          {t("processes.list.contains")}
          <Input value={from} maxLength={1000} onChange={(event) => setFrom(event.target.value)} />
        </Label>
      )}
      <Button type="submit" size="sm" disabled={!condition?.success}>
        {t("processes.form.add")}
      </Button>
    </form>
  );
}
