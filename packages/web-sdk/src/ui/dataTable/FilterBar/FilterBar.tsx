import { type ReactNode } from "react";

import { Button } from "../../button";
import { type FilterChip, type FilterField, isAvailable } from "../filterChips";
import { FilterChipControl } from "./FilterChipControl";
import { FilterCommand } from "./FilterCommand";

type Props = {
  fields: readonly FilterField[];
  chips: readonly FilterChip[];
  onChange: (chips: FilterChip[]) => void;
  maxChips: number;
  text: FilterBarText;
  children?: ReactNode;
  renderPersonPicker?: (props: FilterPersonPickerProps) => ReactNode;
  personLabel?: (id: string) => string | undefined;
};

/** A toolbar that adds field filters and shows their editable chips underneath. */
export function FilterBar({
  fields,
  chips,
  onChange,
  maxChips,
  text,
  children,
  renderPersonPicker,
  personLabel,
}: Props) {
  const offered = renderPersonPicker ? fields : fields.filter(({ kind }) => kind !== "person");
  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {children}
        <FilterCommand
          fields={offered}
          text={text}
          disabled={chips.length >= maxChips || offered.length === 0}
          onAdd={(chip) => onChange([...chips, chip])}
        />
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
          {chips.map((chip, index) => (
            <FilterChipControl
              key={`${chip.field}:${index}`}
              chip={chip}
              field={offered.find(({ name }) => name === chip.field)}
              available={isAvailable(chip, offered)}
              onChange={(next) => onChange(chips.map((item, i) => (i === index ? next : item)))}
              onRemove={() => onChange(chips.filter((_, i) => i !== index))}
              text={text}
              renderPersonPicker={renderPersonPicker}
              personLabel={personLabel}
            />
          ))}
          <Button variant="ghost" size="sm" onClick={() => onChange([])}>
            {text.clear}
          </Button>
        </div>
      )}
    </div>
  );
}

export type FilterBarText = {
  filter: string;
  search: string;
  properties: string;
  values: string;
  noMatches: string;
  select: string;
  clear: string;
  unavailable: string;
  remove: (field: string) => string;
  operator: (field: FilterField, operator: FilterChip["operator"]) => string;
  from: string;
  to: string;
  yes: string;
  no: string;
};

export type FilterPersonPickerProps = {
  field: FilterField;
  ids: readonly string[];
  onChange: (ids: string[]) => void;
};
