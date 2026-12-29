import { NO_RECORD_OPTION, recordOptionValueOf } from "../recordOptionValue";

/** One option a bulk link menu offers, with its cmdk value and the record id to set, or null to clear. */
export type LinkMenuOption = { value: string; recordId: string | null };

/** cmdk's value when the search has no selectable option yet. */
export const NO_ACTIVE_LINK_OPTION = "";

/** The clear option when the field may be emptied, then each linked record, with id-safe command values. */
export function linkMenuOptionsOf(
  records: readonly { id: string }[],
  required: boolean | undefined,
): LinkMenuOption[] {
  return [
    ...(required ? [] : [{ value: NO_RECORD_OPTION, recordId: null }]),
    ...records.map(({ id }) => ({ value: recordOptionValueOf(id), recordId: id })),
  ];
}

/** The active option: a highlighted one when offered, else the first record while typing or the first option. */
export function activeLinkOptionOf(
  options: readonly LinkMenuOption[],
  highlighted: string | null,
  typing: boolean,
): string {
  if (highlighted !== null && options.some(({ value }) => value === highlighted))
    return highlighted;
  const active = typing ? options.find(({ recordId }) => recordId !== null) : options[0];
  return active?.value ?? NO_ACTIVE_LINK_OPTION;
}
