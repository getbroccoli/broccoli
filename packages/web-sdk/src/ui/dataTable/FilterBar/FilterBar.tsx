import { type ReactNode, useState } from "react";

import { X } from "@phosphor-icons/react";

import { Button } from "../../button";
import { type FilterChip, type FilterField, isAvailable, newChip } from "../../../filters";
import { FilterChipControl } from "./FilterChipControl";
import { FilterCommand } from "./FilterCommand";
import { filterBarText } from "./filterBarText";

type Props = {
  fields: readonly FilterField[];
  chips: readonly FilterChip[];
  onChange: (chips: FilterChip[]) => void;
  maxChips: number;
  /** The bar's phrases; the shared ones unless a screen words them its own way. */
  text?: FilterBarText;
  children?: ReactNode;
  renderPersonPicker?: (props: FilterPersonPickerProps) => ReactNode;
  personLabel?: (id: string) => string | undefined;
  /** The picker of a link field's records, which the app searches; without one the bar offers no links. */
  renderLinkPicker?: (props: FilterLinkPickerProps) => ReactNode;
  /** Offers to find the typed text, such as in names; an active query shows as a chip. */
  search?: FilterBarSearch;
  /** Saved views the field offers under a heading. */
  views?: FilterBarViews;
  /** The toolbar's actions, at the end of the filter field's row; the chips never move them. */
  trailing?: ReactNode;
};

/**
 * The filter field of a table toolbar and its editable chips. It renders no box of its own: place
 * it in a wrapping flex row such as `DataTable`'s toolbar; the chips take a line of their own below.
 */
export function FilterBar({
  fields,
  chips,
  onChange,
  maxChips,
  text = filterBarText(),
  children,
  renderPersonPicker,
  personLabel,
  renderLinkPicker,
  search,
  views,
  trailing,
}: Props) {
  const offered = fields.filter(
    ({ kind }) =>
      (kind !== "person" || renderPersonPicker) && (kind !== "link" || renderLinkPicker),
  );
  const { keys, nextKey, remove } = useChipKeys(chips.length);
  const idOf = (field: string, key: number | undefined) => `${field}:${key}`;
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <>
      {children}
      <FilterCommand
        fields={offered}
        text={text}
        canAdd={chips.length < maxChips && offered.length > 0}
        onAddField={(field) => {
          onChange([...chips, newChip(field)]);
          setOpenId(idOf(field.name, nextKey));
        }}
        onAddValue={(field, value) => {
          onChange([...chips, { ...newChip(field), value: [value] }]);
          setOpenId(null);
        }}
        search={search}
        views={views}
      />
      {trailing}
      {(chips.length > 0 || search?.query) && (
        <div className="order-last flex min-w-0 basis-full flex-wrap items-center gap-1.5">
          {search?.query && (
            <span className="inline-flex h-7 max-w-full min-w-0 items-center gap-1 rounded-full border border-border bg-muted/40 pr-1 pl-2.5 text-xs">
              <span className="min-w-0 truncate" title={search.query}>
                “{search.query}”
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                className="shrink-0"
                aria-label={
                  search.removeLabel ? search.removeLabel(search.query) : text.remove(text.search)
                }
                onClick={() => search.onFind(undefined)}
              >
                <X aria-hidden />
              </Button>
            </span>
          )}
          {chips.map((chip, index) => {
            const id = idOf(chip.field, keys[index]);
            return (
              <FilterChipControl
                key={id}
                chip={chip}
                field={offered.find(({ name }) => name === chip.field)}
                available={isAvailable(chip, offered)}
                open={id === openId}
                onOpenChange={(open) => setOpenId(open ? id : null)}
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
            );
          })}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              onChange([]);
              if (search?.query) search.onFind(undefined);
            }}
          >
            {text.clear}
          </Button>
        </div>
      )}
    </>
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
    /** The key the next added chip gets. */
    nextKey: state.nextKey,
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

export type FilterBarSearch = {
  /** The active query, shown as a chip; leave out when finding adds a field filter instead. */
  query?: string;
  /** Finds the text, or clears the query with undefined. */
  onFind: (text: string | undefined) => void;
  /** Whether typed text may be submitted; refusing keeps the entry open with its draft. */
  accepts?: (text: string) => boolean;
  /** Names the find item and the query chip, such as `Find “Ann” in names`. */
  label: (text: string) => string;
  /** A second line under the find item, such as the searched fields and matching rule. */
  description?: string;
  /** The input's placeholder and accessible name when it offers more than finding fields. */
  placeholder?: string;
  /** The remove button's accessible name for the active query. */
  removeLabel?: (query: string) => string;
};

export type FilterBarViews = {
  views: readonly { slug: string; name: string }[];
  onChange: (slug: string) => void;
  heading: string;
};

export type FilterPersonPickerProps = {
  field: FilterField;
  ids: readonly string[];
  onChange: (ids: string[]) => void;
};

/** What a link field's picker gets: the field, with its `to` record type, the picked ids and their change. */
export type FilterLinkPickerProps = FilterPersonPickerProps;
