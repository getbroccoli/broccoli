import { Check, X } from "@phosphor-icons/react";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../dropdown-menu";
import { type FilterChip, type FilterField, operatorsOf, withOperator } from "../../../filters";
import type { FilterBarText, FilterLinkPickerProps, FilterPersonPickerProps } from "./FilterBar";
import { FilterValuePicker } from "./FilterValuePicker";

type Props = {
  chip: FilterChip;
  field: FilterField | undefined;
  available: boolean;
  /** Whether the value picker is open. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (chip: FilterChip) => void;
  onRemove: () => void;
  text: FilterBarText;
  renderPersonPicker?: (props: FilterPersonPickerProps) => ReactNode;
  personLabel?: (id: string) => string | undefined;
  renderLinkPicker?: (props: FilterLinkPickerProps) => ReactNode;
};

export function FilterChipControl({
  chip,
  field,
  available,
  open,
  onOpenChange,
  onChange,
  onRemove,
  text,
  renderPersonPicker,
  personLabel,
  renderLinkPicker,
}: Props) {
  const value =
    chip.operator === "contains" ? (typeof chip.value === "string" ? chip.value : "") : null;
  const [source, setSource] = useState(value);
  const [draft, setDraft] = useState(value ?? "");
  if (source !== value) {
    setSource(value);
    setDraft(value ?? "");
  }
  const applyText = useEffectEvent((typed: string) => onChange({ ...chip, value: typed }));
  useEffect(() => {
    if (!available || value === null || draft === value) return;
    const timer = setTimeout(
      () => applyText(draft.toWellFormed().replaceAll("\0", "")),
      TEXT_PAUSE_MS,
    );
    return () => clearTimeout(timer);
  }, [available, draft, value]);

  const label = field?.label ?? chip.field;
  return (
    <span className="inline-flex max-w-full items-center rounded-[7px] border border-border bg-muted/40 text-xs">
      <span className="truncate px-2 py-1 text-foreground/70">{label}</span>
      {available && field ? (
        <>
          <DropdownMenu>
            <DropdownMenuTrigger
              className="shrink-0 border-l border-border px-2 py-1 text-muted-foreground hover:bg-muted/40"
              aria-label={`${label}: ${text.operator(field, chip.operator)}`}
            >
              {text.operator(field, chip.operator)}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {operatorsOf(field.kind).map((operator) => (
                <DropdownMenuItem
                  key={operator}
                  onClick={() => onChange(withOperator(chip, operator))}
                >
                  <span className="flex-1">{text.operator(field, operator)}</span>
                  {operator === chip.operator && <Check aria-hidden />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {takesValue(chip) && (
            <FilterValuePicker
              field={field}
              chip={chip}
              draft={draft}
              open={open}
              onOpenChange={onOpenChange}
              onChange={(next) => {
                if (chip.operator === "contains" && typeof next === "string") setDraft(next);
                else onChange({ ...chip, value: next });
              }}
              text={text}
              renderPersonPicker={renderPersonPicker}
              personLabel={personLabel}
              renderLinkPicker={renderLinkPicker}
            />
          )}
        </>
      ) : (
        <span className="shrink-0 border-l border-border px-2 py-1 text-muted-foreground">
          {text.notApplied}
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={text.remove(label)}
        className="shrink-0 rounded-r-[7px] border-l border-border px-1.5 py-1 text-muted-foreground hover:bg-muted/40 hover:text-foreground"
      >
        <X aria-hidden size={12} />
      </button>
    </span>
  );
}

/** Typing applies after a pause, even if the popover has closed in the meantime. */
const TEXT_PAUSE_MS = 300;

function takesValue({ operator }: FilterChip): boolean {
  return operator !== "isEmpty" && operator !== "isNotEmpty" && operator !== "isMe";
}
