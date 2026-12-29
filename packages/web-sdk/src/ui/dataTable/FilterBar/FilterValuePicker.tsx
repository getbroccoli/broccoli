import { type ReactNode, useRef } from "react";

import { Checkbox } from "../../checkbox";
import { cn } from "../../class-names";
import { CalendarDayPicker, DatePicker } from "../../date-picker";
import { Input } from "../../input";
import { Popover, PopoverContent, PopoverTrigger } from "../../popover";
import {
  filterChipValueText,
  filterOptionLabelOf,
  type FilterChip,
  type FilterField,
} from "../../../filters";
import { FILTER_MENU_EDGE } from "./filterMenuEdge";
import type { FilterBarText, FilterLinkPickerProps, FilterPersonPickerProps } from "./FilterBar";

type Props = {
  field: FilterField;
  chip: FilterChip;
  draft: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (value: unknown) => void;
  text: FilterBarText;
  renderPersonPicker?: (props: FilterPersonPickerProps) => ReactNode;
  personLabel?: (id: string) => string | undefined;
  renderLinkPicker?: (props: FilterLinkPickerProps) => ReactNode;
};

export function FilterValuePicker({
  field,
  chip,
  draft,
  open,
  onOpenChange,
  onChange,
  text,
  renderPersonPicker,
  personLabel,
  renderLinkPicker,
}: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const { value, operator } = chip;
  const values: unknown[] = Array.isArray(value) ? value : [];
  const ids = takesList(operator)
    ? values.filter((item): item is string => typeof item === "string")
    : [];
  const labels = ids.map((id) => {
    const option = field.options?.find((item) => item.id === id);
    return {
      id,
      label: filterOptionLabelOf(field, id, text.unavailable, personLabel),
      className: option?.className,
      loading: option?.loading,
    };
  });
  const picksOneDate = field.kind === "date" && operator !== "between";
  const shown = filterChipValueText(field, operator, value, text, personLabel);
  const input = (label: string, scalar: unknown, change: (value: unknown) => void) =>
    field.kind === "date" ? (
      <DatePicker
        value={inputText(scalar)}
        onChange={(next) => change(next || null)}
        placeholder={text.select}
        aria-label={label}
      />
    ) : field.kind === "number" ? (
      <NumberBound label={label} value={scalar} onChange={change} />
    ) : (
      <Input
        value={inputText(scalar)}
        maxLength={1000}
        placeholder={label}
        aria-label={label}
        onChange={({ currentTarget }) => change(currentTarget.value)}
      />
    );

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        ref={trigger}
        className="flex min-w-0 items-center gap-1 border-l border-border px-2 py-1 font-medium hover:bg-muted/40"
        aria-label={`${field.label}: ${(takesList(operator) ? labels.map(({ label }) => label).join(", ") : shown) || text.select}`}
      >
        {takesList(operator)
          ? labels.length
            ? labels.map(({ id, label, className, loading }, index) => (
                <span key={id}>
                  {loading ? (
                    <span
                      aria-hidden
                      className="inline-block h-2.5 w-14 animate-pulse rounded bg-muted-foreground/25 align-middle motion-reduce:animate-none"
                    />
                  ) : (
                    <span className={className}>{label}</span>
                  )}
                  {index < labels.length - 1 && ", "}
                </span>
              ))
            : text.select
          : shown || text.select}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={FILTER_MENU_EDGE}
        className={cn("max-w-[calc(100vw-3.25rem)]", picksOneDate && "w-auto p-0")}
        aria-label={field.label}
        // Escape goes back to the chip, even one just added; a click elsewhere keeps its own focus.
        finalFocus={(closedWith) => (closedWith === "keyboard" ? trigger.current : false)}
      >
        {field.kind === "choice" || field.kind === "labels" ? (
          <ChoiceOptions options={field.options} ids={ids} onChange={onChange} />
        ) : field.kind === "person" ? (
          renderPersonPicker?.({ field, ids, onChange })
        ) : field.kind === "link" ? (
          renderLinkPicker?.({ field, ids, onChange })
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
        ) : picksOneDate ? (
          <CalendarDayPicker
            value={inputText(value)}
            onPick={(day) => {
              onChange(day || null);
              onOpenChange(false);
              trigger.current?.focus();
            }}
            autoFocus
          />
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

/** Whether the operator picks a list of values, like is any of and is not any of. */
function takesList(operator: FilterChip["operator"]): boolean {
  return operator === "isAnyOf" || operator === "notAnyOf";
}

function NumberBound({
  label,
  value,
  onChange,
}: {
  label: string;
  value: unknown;
  onChange: (value: number | null) => void;
}) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      step="any"
      defaultValue={inputText(value)}
      placeholder={label}
      aria-label={label}
      onBlur={({ currentTarget }) => {
        if (currentTarget.validity.badInput) {
          currentTarget.value = inputText(value);
          return;
        }
        const next = currentTarget.value === "" ? null : currentTarget.valueAsNumber;
        if (next !== (value ?? null)) onChange(next);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
    />
  );
}

function ChoiceOptions({
  options,
  ids,
  onChange,
}: {
  options: FilterField["options"];
  ids: readonly string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <div className="max-h-60 overflow-y-auto">
      {options?.map(({ id, label, className }) => {
        const selected = ids.includes(id);
        return (
          <label
            key={id}
            className="flex cursor-pointer items-center gap-2 rounded-md p-1.5 hover:bg-muted"
          >
            <Checkbox
              checked={selected}
              disabled={ids.length >= 100 && !selected}
              onCheckedChange={(checked) =>
                onChange(checked ? [...ids, id] : ids.filter((item) => item !== id))
              }
            />
            <span className={className}>{label}</span>
          </label>
        );
      })}
    </div>
  );
}

function inputText(value: unknown): string {
  if (typeof value === "string") return value;
  return typeof value === "number" ? String(value) : "";
}
