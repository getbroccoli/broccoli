import { type ReactNode, useState } from "react";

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
  /** The picker of a link field's records, which the app searches; without one the bar offers no links. */
  renderLinkPicker?: (props: FilterLinkPickerProps) => ReactNode;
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
  renderLinkPicker,
}: Props) {
  const offered = fields.filter(
    ({ kind }) =>
      (kind !== "person" || renderPersonPicker) && (kind !== "link" || renderLinkPicker),
  );
  const { keys, remove } = useChipKeys(chips.length);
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
              key={`${chip.field}:${keys[index]}`}
              chip={chip}
              field={offered.find(({ name }) => name === chip.field)}
              available={isAvailable(chip, offered)}
              onChange={(next) => onChange(chips.map((item, i) => (i === index ? next : item)))}
              onRemove={() => {
                remove(index);
                onChange(chips.filter((_, i) => i !== index));
              }}
              text={text}
              renderPersonPicker={renderPersonPicker}
              personLabel={personLabel}
              renderLinkPicker={renderLinkPicker}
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

/** Keeps pending text edits attached to their chip when the next render moves it. */
function useChipKeys(count: number) {
  const [state, setState] = useState(() => ({
    keys: Array.from({ length: count }, (_, index) => index),
    nextKey: count,
    removed: null as number | null,
  }));
  if (state.keys.length !== count) {
    let kept: number[] = [];
    if (count > state.keys.length) kept = state.keys;
    if (count === state.keys.length - 1 && state.removed !== null) {
      kept = state.keys.filter((_, index) => index !== state.removed);
    }
    const added = count - kept.length;
    setState({
      keys: [...kept, ...Array.from({ length: added }, (_, index) => state.nextKey + index)],
      nextKey: state.nextKey + added,
      removed: null,
    });
  }
  return {
    keys: state.keys,
    remove: (index: number) => setState({ ...state, removed: index }),
  };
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
  /** Shown in place of a chip's operator and value when its condition is not sent. */
  notApplied: string;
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

/** What a link field's picker gets: the field, with its `to` record type, the picked ids and their change. */
export type FilterLinkPickerProps = FilterPersonPickerProps;
