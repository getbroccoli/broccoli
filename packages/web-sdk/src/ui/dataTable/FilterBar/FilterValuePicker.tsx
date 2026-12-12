import { type ReactNode } from "react";

import { formatCalendarDate } from "../../../format";
import { Checkbox } from "../../checkbox";
import { DatePicker } from "../../date-picker";
import { Input } from "../../input";
import { Popover, PopoverContent, PopoverTrigger } from "../../popover";
import type { FilterChip, FilterField } from "../filterChips";
import type { FilterBarText, FilterPersonPickerProps } from "./FilterBar";

type Props = {
  field: FilterField;
  chip: FilterChip;
  draft: string;
  onChange: (value: unknown) => void;
  text: FilterBarText;
  renderPersonPicker?: (props: FilterPersonPickerProps) => ReactNode;
  personLabel?: (id: string) => string | undefined;
};

export function FilterValuePicker({
  field,
  chip,
  draft,
  onChange,
  text,
  renderPersonPicker,
  personLabel,
}: Props) {
  const { value, operator } = chip;
  const values: unknown[] = Array.isArray(value) ? value : [];
  const ids =
    operator === "isAnyOf" ? values.filter((item): item is string => typeof item === "string") : [];
  const labels = ids.map((id) => {
    const option = field.options?.find((item) => item.id === id);
    return {
      id,
      label: option?.label ?? personLabel?.(id) ?? text.unavailable,
      className: option?.className,
    };
  });
  const format = (scalar: unknown) =>
    field.kind === "date" && typeof scalar === "string"
      ? formatCalendarDate(scalar)
      : inputText(scalar);
  const shown =
    operator === "between"
      ? values.some((bound) => bound != null)
        ? `${format(values[0]) || text.select} – ${format(values[1]) || text.select}`
        : text.select
      : field.kind === "boolean" && value !== null
        ? value
          ? text.yes
          : text.no
        : format(value);
  const input = (label: string, scalar: unknown, change: (value: unknown) => void) =>
    field.kind === "date" ? (
      <DatePicker
        value={inputText(scalar)}
        onChange={(next) => change(next || null)}
        placeholder={text.select}
        aria-label={label}
      />
    ) : (
      <Input
        type={field.kind === "number" ? "number" : "text"}
        step={field.kind === "number" ? "any" : undefined}
        value={inputText(scalar)}
        maxLength={field.kind === "text" ? 1000 : undefined}
        placeholder={label}
        aria-label={label}
        onChange={({ currentTarget }) =>
          change(
            field.kind === "number"
              ? Number.isFinite(currentTarget.valueAsNumber)
                ? currentTarget.valueAsNumber
                : null
              : currentTarget.value,
          )
        }
      />
    );

  return (
    <Popover>
      <PopoverTrigger
        className="flex min-w-0 items-center gap-1 truncate border-l border-border px-2 py-1 font-medium hover:bg-muted/40"
        aria-label={`${field.label}: ${(operator === "isAnyOf" ? labels.map(({ label }) => label).join(", ") : shown) || text.select}`}
      >
        {operator === "isAnyOf"
          ? labels.length
            ? labels.map(({ id, label, className }, index) => (
                <span key={id} className="truncate">
                  <span className={className}>{label}</span>
                  {index < labels.length - 1 && ", "}
                </span>
              ))
            : text.select
          : shown || text.select}
      </PopoverTrigger>
      <PopoverContent align="start" className="max-w-[90vw]" aria-label={field.label}>
        {field.kind === "choice" ? (
          <div className="max-h-60 overflow-y-auto">
            {field.options?.map(({ id, label, className }) => (
              <label
                key={id}
                className="flex cursor-pointer items-center gap-2 rounded-md p-1.5 hover:bg-muted"
              >
                <Checkbox
                  checked={ids.includes(id)}
                  disabled={ids.length >= 100 && !ids.includes(id)}
                  onCheckedChange={(checked) =>
                    onChange(checked ? [...ids, id] : ids.filter((item) => item !== id))
                  }
                />
                <span className={className}>{label}</span>
              </label>
            ))}
          </div>
        ) : field.kind === "person" ? (
          renderPersonPicker?.({ field, ids, onChange })
        ) : field.kind === "boolean" ? (
          <div className="flex gap-2">
            {[true, false].map((choice) => (
              <button
                key={String(choice)}
                type="button"
                aria-pressed={value === choice}
                onClick={() => onChange(choice)}
                className="rounded-md border px-3 py-1.5 aria-pressed:bg-muted"
              >
                {choice ? text.yes : text.no}
              </button>
            ))}
          </div>
        ) : operator === "between" ? (
          <>
            {input(text.from, values[0], (next) => onChange([next, values[1]]))}
            {input(text.to, values[1], (next) => onChange([values[0], next]))}
          </>
        ) : (
          input(field.label, field.kind === "text" ? draft : value, onChange)
        )}
      </PopoverContent>
    </Popover>
  );
}

function inputText(value: unknown): string {
  if (typeof value === "string") return value;
  return typeof value === "number" ? String(value) : "";
}
